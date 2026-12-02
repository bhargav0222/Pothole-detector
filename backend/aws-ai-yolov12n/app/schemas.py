"""Response models exposed by the inference API."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class Coordinates(BaseModel):
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)


class BoundingBox(BaseModel):
    x1: float
    y1: float
    x2: float
    y2: float
    width: float
    height: float


class Detection(BaseModel):
    class_id: int
    label: str
    confidence: float = Field(ge=0, le=1)
    box: BoundingBox
    normalized_area: float = Field(ge=0, le=1)
    track_id: int | None = None


class DetectionSummary(BaseModel):
    pothole_count: int = 0
    crack_count: int = 0
    unpaved_or_heavy_damage_count: int = 0
    severity_score: float = Field(ge=0, le=100)
    severity_level: Literal["none", "low", "moderate", "high", "critical"]


class ModelInfo(BaseModel):
    name: str
    path: str
    source: Literal["custom", "base"]
    ready: bool
    road_condition_trained: bool
    labels: list[str]


class ImageDetectionResponse(BaseModel):
    ok: bool = True
    source_type: Literal["image"] = "image"
    model: ModelInfo
    coordinates: Coordinates
    image_width: int
    image_height: int
    detections: list[Detection]
    summary: DetectionSummary
    debug_image_base64: str | None = None


class VideoFrameResult(BaseModel):
    frame_index: int
    timestamp_seconds: float
    detections: list[Detection]


class VideoDetectionResponse(BaseModel):
    ok: bool = True
    source_type: Literal["video"] = "video"
    model: ModelInfo
    coordinates: Coordinates
    video_fps: float
    video_frame_count: int
    sampled_frame_count: int
    detections: list[Detection]
    summary: DetectionSummary
    frame_results: list[VideoFrameResult] | None = None
    debug_image_base64: str | None = None


class ImageMatchThresholds(BaseModel):
    min_matches: int = 15
    min_score: float = 0.50


class ImageMatchResponse(BaseModel):
    ok: bool = True
    engine: str
    is_duplicate: bool
    num_matches: int
    inliers_count: int
    match_score: float
    keypoints_a: int
    keypoints_b: int
    thresholds: ImageMatchThresholds

