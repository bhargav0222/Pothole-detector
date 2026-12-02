"""FastAPI application for image and video road-condition detection."""

from __future__ import annotations

import hmac
import os
import tempfile
from pathlib import Path
from typing import Annotated

import cv2
import numpy as np
from fastapi import FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import (
    API_KEY,
    DEFAULT_VIDEO_SAMPLE_FPS,
    MAX_IMAGE_BYTES,
    MAX_VIDEO_BYTES,
    MAX_VIDEO_SAMPLED_FRAMES,
)
from .detector import _severity, detector
from .errors import AiServiceError, InvalidMediaError, ModelUnavailableError
from .matcher import matcher
from .schemas import ImageDetectionResponse, ImageMatchResponse, VideoDetectionResponse


app = FastAPI(
    title="Pothole Reporter AI Service",
    version="1.0.0",
    description="Private road-condition inference service for mobile and web clients.",
)

allowed_origins = [
    origin.strip()
    for origin in os.getenv("AI_SERVER_ALLOWED_ORIGINS", "http://localhost:3000,http://localhost:8081").split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "X-API-Key"],
)


def _check_api_key(x_api_key: str | None) -> None:
    if API_KEY and not (x_api_key and hmac.compare_digest(x_api_key, API_KEY)):
        raise HTTPException(status_code=401, detail="A valid X-API-Key is required.")


def _coordinates(latitude: float | None, longitude: float | None) -> dict[str, float | None]:
    if (latitude is None) != (longitude is None):
        raise HTTPException(status_code=422, detail="Latitude and longitude must be sent together.")
    return {"latitude": latitude, "longitude": longitude}


def _suffix(filename: str | None, fallback: str) -> str:
    suffix = Path(filename or "").suffix.lower()
    return suffix if suffix and len(suffix) <= 8 else fallback


def _save_upload(upload: UploadFile, limit: int, suffix: str) -> Path:
    total = 0
    temporary = tempfile.NamedTemporaryFile(prefix="pothole-ai-", suffix=suffix, delete=False)
    path = Path(temporary.name)
    try:
        while chunk := upload.file.read(1024 * 1024):
            total += len(chunk)
            if total > limit:
                raise HTTPException(status_code=413, detail=f"Upload exceeds the {limit // (1024 * 1024)} MB limit.")
            temporary.write(chunk)
    except Exception:
        temporary.close()
        path.unlink(missing_ok=True)
        raise
    temporary.close()
    if total == 0:
        path.unlink(missing_ok=True)
        raise HTTPException(status_code=422, detail="The uploaded file is empty.")
    return path


def _image_payload(path: Path, latitude: float | None, longitude: float | None, include_debug: bool) -> dict:
    raw = path.read_bytes()
    image = cv2.imdecode(np.frombuffer(raw, dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise InvalidMediaError("The file is not a readable image.")
    detections = detector.infer_image(image)
    height, width = image.shape[:2]
    return {
        "model": detector.model_info(),
        "coordinates": _coordinates(latitude, longitude),
        "image_width": width,
        "image_height": height,
        "detections": detections,
        "summary": _severity(detections),
        "debug_image_base64": detector.debug_preview(image, detections) if include_debug else None,
    }


@app.exception_handler(AiServiceError)
async def ai_service_error_handler(_request: Request, exc: AiServiceError):
    status = 503 if isinstance(exc, ModelUnavailableError) else 422
    return JSONResponse(status_code=status, content={"ok": False, "error": str(exc)})


@app.get("/api/v1/health")
def health() -> dict:
    model = detector.model_info()
    return {"status": "ok", "model_ready": model["ready"], "model": model}


@app.get("/api/v1/model/status")
def model_status(x_api_key: Annotated[str | None, Header()] = None) -> dict:
    _check_api_key(x_api_key)
    return detector.model_info()


@app.post("/api/v1/model/reload")
def reload_model(x_api_key: Annotated[str | None, Header()] = None) -> dict:
    _check_api_key(x_api_key)
    return {"ok": True, "model": detector.reload()}


@app.post("/api/v1/detect/image", response_model=ImageDetectionResponse)
async def detect_image(
    file: Annotated[UploadFile, File(description="JPEG, PNG, or WEBP road image")],
    latitude: Annotated[float | None, Form()] = None,
    longitude: Annotated[float | None, Form()] = None,
    include_debug_preview: Annotated[bool, Form()] = False,
    x_api_key: Annotated[str | None, Header()] = None,
) -> dict:
    _check_api_key(x_api_key)
    path = _save_upload(file, MAX_IMAGE_BYTES, _suffix(file.filename, ".jpg"))
    try:
        return await run_in_threadpool(_image_payload, path, latitude, longitude, include_debug_preview)
    finally:
        path.unlink(missing_ok=True)


@app.post("/api/v1/detect/video", response_model=VideoDetectionResponse)
async def detect_video(
    file: Annotated[UploadFile, File(description="MP4 or MOV camera sweep")],
    latitude: Annotated[float | None, Form()] = None,
    longitude: Annotated[float | None, Form()] = None,
    sample_fps: Annotated[float, Form(ge=1, le=30)] = DEFAULT_VIDEO_SAMPLE_FPS,
    max_sampled_frames: Annotated[int, Form(ge=1, le=MAX_VIDEO_SAMPLED_FRAMES)] = MAX_VIDEO_SAMPLED_FRAMES,
    include_frame_results: Annotated[bool, Form()] = False,
    include_debug_preview: Annotated[bool, Form()] = False,
    x_api_key: Annotated[str | None, Header()] = None,
) -> dict:
    _check_api_key(x_api_key)
    path = _save_upload(file, MAX_VIDEO_BYTES, _suffix(file.filename, ".mp4"))
    try:
        result = await run_in_threadpool(
            detector.analyze_video,
            path,
            sample_fps,
            max_sampled_frames,
            include_frame_results,
            include_debug_preview,
        )
        return {"model": detector.model_info(), "coordinates": _coordinates(latitude, longitude), **result}
    finally:
        path.unlink(missing_ok=True)


@app.post("/api/v1/match/pair", response_model=ImageMatchResponse)
async def match_pair(
    file_a: Annotated[UploadFile, File(description="First road or pothole image (JPEG, PNG)")],
    file_b: Annotated[UploadFile, File(description="Second road or pothole image (JPEG, PNG)")],
    min_matches: Annotated[int, Form()] = 15,
    min_score: Annotated[float, Form()] = 0.50,
    x_api_key: Annotated[str | None, Header()] = None,
) -> dict:
    _check_api_key(x_api_key)
    path_a = _save_upload(file_a, MAX_IMAGE_BYTES, _suffix(file_a.filename, ".jpg"))
    path_b = _save_upload(file_b, MAX_IMAGE_BYTES, _suffix(file_b.filename, ".jpg"))
    try:
        raw_a = path_a.read_bytes()
        raw_b = path_b.read_bytes()
        img_a = cv2.imdecode(np.frombuffer(raw_a, dtype=np.uint8), cv2.IMREAD_COLOR)
        img_b = cv2.imdecode(np.frombuffer(raw_b, dtype=np.uint8), cv2.IMREAD_COLOR)
        if img_a is None or img_b is None:
            raise InvalidMediaError("One or both uploaded files are not readable images.")

        result = await run_in_threadpool(
            matcher.match_numpy_images,
            img_a,
            img_b,
            min_matches,
            min_score,
        )
        return {"ok": True, **result}
    finally:
        path_a.unlink(missing_ok=True)
        path_b.unlink(missing_ok=True)
