"""Compare road-condition detectors on the same held-out YOLO test split.

YOLOv8 uses `pothole` for both potholes and cracks and `unpaved` for severe
unpaved roads. The two YOLOv12 models keep the three original classes, so this
script compares all models on two operational categories:
`pothole_or_crack` and `unpaved_or_heavy_damage`.
"""

from __future__ import annotations

import argparse
import json
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable

import cv2
import numpy as np
from ultralytics import YOLO


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DATASET = ROOT / "dataset" / "prepared" / "road_condition_three_class_yolov12"
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
CATEGORIES = ("pothole_or_crack", "unpaved_or_heavy_damage")


@dataclass(frozen=True)
class ModelSpec:
    name: str
    path: Path
    class_map: dict[int, str]


MODELS = {
    "yolov8n": ModelSpec(
        "yolov8n",
        ROOT / "backend" / "ai" / "weights" / "pothole_nano_best.pt",
        {1: "pothole_or_crack", 2: "unpaved_or_heavy_damage"},
    ),
    "yolov12n": ModelSpec(
        "yolov12n",
        ROOT / "backend" / "ai" / "weights" / "road_condition_yolov12n.pt",
        {0: "pothole_or_crack", 1: "pothole_or_crack", 2: "unpaved_or_heavy_damage"},
    ),
    "yolov12s": ModelSpec(
        "yolov12s",
        Path(r"C:\Users\bharg\Downloads\epoch45.pt"),
        {0: "pothole_or_crack", 1: "pothole_or_crack", 2: "unpaved_or_heavy_damage"},
    ),
}


def box_iou(box: np.ndarray, boxes: np.ndarray) -> np.ndarray:
    left_top = np.maximum(box[:2], boxes[:, :2])
    right_bottom = np.minimum(box[2:], boxes[:, 2:])
    intersection = np.maximum(right_bottom - left_top, 0).prod(axis=1)
    area_a = max(0.0, (box[2] - box[0]) * (box[3] - box[1]))
    area_b = np.maximum(boxes[:, 2] - boxes[:, 0], 0) * np.maximum(boxes[:, 3] - boxes[:, 1], 0)
    return intersection / np.maximum(area_a + area_b - intersection, 1e-9)


def read_labels(image_path: Path, dataset: Path) -> dict[str, list[np.ndarray]]:
    relative = image_path.relative_to(dataset / "images" / "test")
    label_path = dataset / "labels" / "test" / relative.with_suffix(".txt")
    image = cv2.imread(str(image_path))
    if image is None:
        raise RuntimeError(f"Cannot read image: {image_path}")
    height, width = image.shape[:2]
    result = {category: [] for category in CATEGORIES}
    if not label_path.exists():
        return result

    target_map = {0: "pothole_or_crack", 1: "pothole_or_crack", 2: "unpaved_or_heavy_damage"}
    for line in label_path.read_text(encoding="utf-8").splitlines():
        parts = line.split()
        if len(parts) < 5:
            continue
        class_id = int(float(parts[0]))
        category = target_map.get(int(class_id))
        if category is None:
            continue
        values = list(map(float, parts[1:]))
        if len(values) == 4:
            cx, cy, box_width, box_height = values
            x1 = (cx - box_width / 2) * width
            y1 = (cy - box_height / 2) * height
            x2 = (cx + box_width / 2) * width
            y2 = (cy + box_height / 2) * height
        else:
            # Segmentation labels are converted to their enclosing box.
            points = np.asarray(values, dtype=np.float32).reshape(-1, 2)
            x1, y1 = points.min(axis=0) * [width, height]
            x2, y2 = points.max(axis=0) * [width, height]
        result[category].append(np.array([x1, y1, x2, y2], dtype=np.float32))
    return result


def average_precision(predictions: list[tuple[float, bool]], ground_truth: int) -> float:
    if not predictions or not ground_truth:
        return 0.0
    ordered = sorted(predictions, key=lambda item: item[0], reverse=True)
    true_positive = np.cumsum([int(match) for _, match in ordered])
    false_positive = np.cumsum([int(not match) for _, match in ordered])
    recall = true_positive / ground_truth
    precision = true_positive / np.maximum(true_positive + false_positive, 1)
    recall = np.concatenate(([0.0], recall, [1.0]))
    precision = np.concatenate(([0.0], precision, [0.0]))
    precision = np.maximum.accumulate(precision[::-1])[::-1]
    return float(np.sum((recall[1:] - recall[:-1]) * precision[1:]))


def chunks(values: list[Path], size: int) -> Iterable[list[Path]]:
    for index in range(0, len(values), size):
        yield values[index:index + size]


def evaluate(spec: ModelSpec, dataset: Path, batch: int, imgsz: int, confidence: float) -> dict:
    if not spec.path.exists():
        raise FileNotFoundError(spec.path)
    images = sorted(path for path in (dataset / "images" / "test").rglob("*") if path.suffix.lower() in IMAGE_EXTENSIONS)
    if not images:
        raise RuntimeError("No test images found")

    ground_truth_count = {category: 0 for category in CATEGORIES}
    predictions = {category: [] for category in CATEGORIES}
    threshold_matches = {category: 0 for category in CATEGORIES}
    threshold_predictions = {category: 0 for category in CATEGORIES}
    model = YOLO(str(spec.path))
    started = time.perf_counter()

    for batch_index, image_batch in enumerate(chunks(images, batch), start=1):
        labels_batch = [read_labels(path, dataset) for path in image_batch]
        results = model.predict(
            source=[str(path) for path in image_batch],
            imgsz=imgsz,
            batch=batch,
            conf=confidence,
            iou=0.7,
            device="cpu",
            verbose=False,
        )
        for result, labels in zip(results, labels_batch, strict=True):
            for category in CATEGORIES:
                ground_truth_count[category] += len(labels[category])
            if result.boxes is None:
                continue
            boxes = result.boxes.xyxy.cpu().numpy()
            classes = result.boxes.cls.cpu().numpy().astype(int)
            scores = result.boxes.conf.cpu().numpy()
            matched = {category: np.zeros(len(labels[category]), dtype=bool) for category in CATEGORIES}
            for box, class_id, score in zip(boxes, classes, scores, strict=True):
                category = spec.class_map.get(int(class_id))
                if category is None:
                    continue
                threshold_predictions[category] += 1
                candidates = np.asarray(labels[category], dtype=np.float32)
                is_match = False
                if len(candidates):
                    ious = box_iou(box, candidates)
                    candidate_index = int(np.argmax(ious))
                    if ious[candidate_index] >= 0.5 and not matched[category][candidate_index]:
                        matched[category][candidate_index] = True
                        is_match = True
                        threshold_matches[category] += 1
                predictions[category].append((float(score), is_match))
        processed = min(batch_index * batch, len(images))
        if processed % 100 == 0 or processed == len(images):
            print(f"{spec.name}: processed {processed}/{len(images)} images", flush=True)

    total_seconds = time.perf_counter() - started
    classes = {}
    for category in CATEGORIES:
        prediction_count = threshold_predictions[category]
        matches = threshold_matches[category]
        classes[category] = {
            "ground_truth": ground_truth_count[category],
            "predictions": prediction_count,
            "precision_at_conf": matches / prediction_count if prediction_count else 0.0,
            "recall_at_conf": matches / ground_truth_count[category] if ground_truth_count[category] else 0.0,
            "ap50": average_precision(predictions[category], ground_truth_count[category]),
        }
    return {
        "path": str(spec.path),
        "size_mb": spec.path.stat().st_size / 1024 / 1024,
        "speed": {
            "total_seconds": total_seconds,
            "images": len(images),
            "seconds_per_image": total_seconds / len(images),
            "images_per_second": len(images) / total_seconds,
            "batch": batch,
            "imgsz": imgsz,
        },
        "scores": {
            "macro_ap50": float(np.mean([classes[category]["ap50"] for category in CATEGORIES])),
            "macro_precision_at_conf": float(np.mean([classes[category]["precision_at_conf"] for category in CATEGORIES])),
            "macro_recall_at_conf": float(np.mean([classes[category]["recall_at_conf"] for category in CATEGORIES])),
            "confidence_threshold": confidence,
            "classes": classes,
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--models", nargs="+", choices=MODELS.keys(), default=list(MODELS))
    parser.add_argument("--dataset", type=Path, default=DEFAULT_DATASET)
    parser.add_argument("--batch", type=int, default=1, help="Images per inference call; 1 keeps RAM usage minimal.")
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--conf", type=float, default=0.25)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--yolov12n-path", type=Path, help="Path to a trained YOLOv12n .pt checkpoint.")
    parser.add_argument("--yolov12s-path", type=Path, help="Path to a trained YOLOv12s .pt checkpoint.")
    args = parser.parse_args()

    if args.yolov12n_path:
        MODELS["yolov12n"] = ModelSpec(
            "yolov12n",
            args.yolov12n_path,
            MODELS["yolov12n"].class_map,
        )

    if args.yolov12s_path:
        MODELS["yolov12s"] = ModelSpec(
            "yolov12s",
            args.yolov12s_path,
            MODELS["yolov12s"].class_map,
        )

    summary = {
        "dataset": str(args.dataset),
        "split": "test",
        "task": "IoU 0.5; pothole/crack merged for comparison with YOLOv8n",
        "models": {name: evaluate(MODELS[name], args.dataset, args.batch, args.imgsz, args.conf) for name in args.models},
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
