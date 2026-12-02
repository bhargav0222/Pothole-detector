"""Efficient, local YOLO inference for images and sampled video frames."""

from __future__ import annotations

import base64
import math
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from .config import (
    BASE_MODEL_PATH,
    CONFIDENCE_THRESHOLD,
    CUSTOM_MODEL_PATH,
    IMAGE_SIZE,
    ROAD_CONDITION_LABELS,
    TRACK_IOU_THRESHOLD,
)
from .errors import InvalidMediaError, ModelUnavailableError


@dataclass
class Track:
    track_id: int
    label: str
    box: list[float]
    last_seen_frame: int
    best_detection: dict[str, Any]


def _iou(left: list[float], right: list[float]) -> float:
    x1 = max(left[0], right[0])
    y1 = max(left[1], right[1])
    x2 = min(left[2], right[2])
    y2 = min(left[3], right[3])
    intersection = max(0.0, x2 - x1) * max(0.0, y2 - y1)
    left_area = max(0.0, left[2] - left[0]) * max(0.0, left[3] - left[1])
    right_area = max(0.0, right[2] - right[0]) * max(0.0, right[3] - right[1])
    union = left_area + right_area - intersection
    return intersection / union if union else 0.0


def _severity(detections: list[dict[str, Any]]) -> dict[str, Any]:
    """A visual severity heuristic; it is intentionally not claimed as physical depth."""
    counts = {label: 0 for label in ROAD_CONDITION_LABELS}
    for detection in detections:
        if detection["label"] in counts:
            counts[detection["label"]] += 1

    pothole_impact = sum(
        detection["confidence"] * (0.5 + min(detection["normalized_area"] * 22, 2.0))
        for detection in detections
        if detection["label"] == "pothole"
    )
    crack_impact = sum(
        detection["confidence"] * (0.3 + min(detection["normalized_area"] * 12, 1.0))
        for detection in detections
        if detection["label"] == "crack"
    )
    unpaved_impact = sum(
        detection["confidence"] * (0.8 + min(detection["normalized_area"] * 18, 1.5))
        for detection in detections
        if detection["label"] == "unpaved_or_heavy_damage"
    )
    score = min(100.0, round(18 * (pothole_impact + crack_impact + unpaved_impact), 1))
    if score == 0:
        level = "none"
    elif score < 20:
        level = "low"
    elif score < 45:
        level = "moderate"
    elif score < 70:
        level = "high"
    else:
        level = "critical"
    return {
        "pothole_count": counts["pothole"],
        "crack_count": counts["crack"],
        "unpaved_or_heavy_damage_count": counts["unpaved_or_heavy_damage"],
        "severity_score": score,
        "severity_level": level,
    }


class RoadConditionDetector:
    """Owns one cached YOLO model and exposes safe reload and inference methods."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._model: Any | None = None
        self._loaded_path: Path | None = None
        self._labels: dict[int, str] = {}

    @staticmethod
    def active_model_path() -> tuple[Path, str]:
        if CUSTOM_MODEL_PATH.is_file():
            return CUSTOM_MODEL_PATH, "custom"
        return BASE_MODEL_PATH, "base"

    def _load_if_needed(self) -> Any:
        path, _ = self.active_model_path()
        with self._lock:
            if self._model is not None and self._loaded_path == path:
                return self._model
            if not path.is_file():
                raise ModelUnavailableError(
                    f"Model file is missing: {path}. Place yolov12s.pt in weights/ or add trained best.pt."
                )
            try:
                from ultralytics import YOLO

                model = YOLO(str(path))
            except Exception as exc:
                raise ModelUnavailableError(f"Unable to load model {path.name}: {exc}") from exc
            self._model = model
            self._loaded_path = path
            self._labels = {int(key): str(value) for key, value in model.names.items()}
            return model

    def reload(self) -> dict[str, Any]:
        with self._lock:
            self._model = None
            self._loaded_path = None
            self._labels = {}
        self._load_if_needed()
        return self.model_info()

    def model_info(self) -> dict[str, Any]:
        path, source = self.active_model_path()
        if self._loaded_path == path:
            labels = list(self._labels.values())
        else:
            labels = []
        return {
            "name": path.name,
            "path": str(path),
            "source": source,
            "ready": path.is_file(),
            "road_condition_trained": bool(ROAD_CONDITION_LABELS.intersection(labels)),
            "labels": labels,
        }

    def infer_image(self, image: np.ndarray) -> list[dict[str, Any]]:
        if image is None or image.size == 0:
            raise InvalidMediaError("The image could not be decoded.")
        model = self._load_if_needed()
        height, width = image.shape[:2]
        with self._lock:
            results = model.predict(
                source=image,
                conf=CONFIDENCE_THRESHOLD,
                imgsz=IMAGE_SIZE,
                verbose=False,
            )

        detections: list[dict[str, Any]] = []
        for result in results:
            if result.boxes is None:
                continue
            for box in result.boxes:
                class_id = int(box.cls[0].item())
                confidence = float(box.conf[0].item())
                x1, y1, x2, y2 = [float(value) for value in box.xyxy[0].tolist()]
                x1, x2 = sorted((max(0.0, x1), min(float(width), x2)))
                y1, y2 = sorted((max(0.0, y1), min(float(height), y2)))
                area = max(0.0, x2 - x1) * max(0.0, y2 - y1)
                detections.append(
                    {
                        "class_id": class_id,
                        "label": self._labels.get(class_id, str(class_id)),
                        "confidence": round(confidence, 5),
                        "box": {
                            "x1": round(x1, 2),
                            "y1": round(y1, 2),
                            "x2": round(x2, 2),
                            "y2": round(y2, 2),
                            "width": round(max(0.0, x2 - x1), 2),
                            "height": round(max(0.0, y2 - y1), 2),
                        },
                        "normalized_area": round(area / float(width * height), 6),
                    }
                )
        return detections

    @staticmethod
    def debug_preview(image: np.ndarray, detections: list[dict[str, Any]]) -> str:
        canvas = image.copy()
        colors = {
            "pothole": (180, 60, 190),
            "crack": (0, 180, 255),
            "unpaved_or_heavy_damage": (50, 50, 230),
        }
        for detection in detections:
            box = detection["box"]
            color = colors.get(detection["label"], (90, 220, 90))
            start = (int(box["x1"]), int(box["y1"]))
            end = (int(box["x2"]), int(box["y2"]))
            cv2.rectangle(canvas, start, end, color, 2)
            label = f"{detection['label']} {detection['confidence']:.2f}"
            cv2.putText(canvas, label, (start[0], max(20, start[1] - 7)), cv2.FONT_HERSHEY_SIMPLEX, 0.55, color, 2)
        ok, encoded = cv2.imencode(".jpg", canvas, [cv2.IMWRITE_JPEG_QUALITY, 85])
        if not ok:
            return ""
        return base64.b64encode(encoded.tobytes()).decode("ascii")

    @staticmethod
    def assign_tracks(
        tracks: list[Track], detections: list[dict[str, Any]], frame_index: int
    ) -> None:
        for detection in detections:
            box = detection["box"]
            xyxy = [box["x1"], box["y1"], box["x2"], box["y2"]]
            candidates = [
                track
                for track in tracks
                if track.label == detection["label"] and frame_index - track.last_seen_frame <= 12
            ]
            match = max(candidates, key=lambda track: _iou(track.box, xyxy), default=None)
            if match is not None and _iou(match.box, xyxy) >= TRACK_IOU_THRESHOLD:
                match.box = xyxy
                match.last_seen_frame = frame_index
                if detection["confidence"] > match.best_detection["confidence"]:
                    match.best_detection = detection.copy()
                detection["track_id"] = match.track_id
                continue
            track_id = len(tracks) + 1
            detection["track_id"] = track_id
            tracks.append(
                Track(
                    track_id=track_id,
                    label=detection["label"],
                    box=xyxy,
                    last_seen_frame=frame_index,
                    best_detection=detection.copy(),
                )
            )

    def analyze_video(
        self,
        video_path: Path,
        sample_fps: float,
        max_frames: int,
        include_frame_results: bool,
        include_debug_preview: bool,
    ) -> dict[str, Any]:
        capture = cv2.VideoCapture(str(video_path))
        if not capture.isOpened():
            raise InvalidMediaError("The video could not be opened. Use a standard MP4 or MOV file.")
        source_fps = capture.get(cv2.CAP_PROP_FPS) or 0.0
        total_frames = int(capture.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        if source_fps <= 0:
            capture.release()
            raise InvalidMediaError("The video does not contain usable frame-rate metadata.")
        step = max(1, int(round(source_fps / max(sample_fps, 0.1))))
        tracks: list[Track] = []
        frames: list[dict[str, Any]] = []
        frame_index = 0
        sampled = 0
        debug_image = ""
        try:
            while sampled < max_frames:
                ok, image = capture.read()
                if not ok:
                    break
                if frame_index % step == 0:
                    detections = self.infer_image(image)
                    self.assign_tracks(tracks, detections, frame_index)
                    sampled += 1
                    if include_frame_results:
                        frames.append(
                            {
                                "frame_index": frame_index,
                                "timestamp_seconds": round(frame_index / source_fps, 3),
                                "detections": detections,
                            }
                        )
                    if include_debug_preview and detections:
                        debug_image = self.debug_preview(image, detections)
                frame_index += 1
        finally:
            capture.release()

        unique_detections = [track.best_detection for track in tracks]
        return {
            "video_fps": round(source_fps, 3),
            "video_frame_count": total_frames,
            "sampled_frame_count": sampled,
            "detections": unique_detections,
            "summary": _severity(unique_detections),
            "frame_results": frames if include_frame_results else None,
            "debug_image_base64": debug_image or None,
        }


detector = RoadConditionDetector()
