"""Configuration for the standalone AI inference service."""

from __future__ import annotations

import os
from pathlib import Path


SERVICE_ROOT = Path(__file__).resolve().parents[1]
WEIGHTS_DIR = SERVICE_ROOT / "weights"
CANONICAL_MODEL_PATH = SERVICE_ROOT.parent / "ai" / "weights" / "road_condition_yolov12n.pt"


def _load_env_file(path: Path) -> None:
    """Load the simple KEY=value file used by local and systemd deployments."""
    if not path.is_file():
        return
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_env_file(SERVICE_ROOT / ".env")


def _path_from_env(name: str, default: Path) -> Path:
    value = os.getenv(name)
    return Path(value).expanduser().resolve() if value else default.resolve()


BASE_MODEL_PATH = _path_from_env("AI_SERVER_BASE_MODEL_PATH", CANONICAL_MODEL_PATH)
CUSTOM_MODEL_PATH = _path_from_env("AI_SERVER_CUSTOM_MODEL_PATH", CANONICAL_MODEL_PATH)
CONFIDENCE_THRESHOLD = float(os.getenv("AI_SERVER_CONFIDENCE", "0.40"))
IMAGE_SIZE = int(os.getenv("AI_SERVER_IMAGE_SIZE", "640"))
MAX_IMAGE_BYTES = int(os.getenv("AI_SERVER_MAX_IMAGE_BYTES", str(20 * 1024 * 1024)))
MAX_VIDEO_BYTES = int(os.getenv("AI_SERVER_MAX_VIDEO_BYTES", str(250 * 1024 * 1024)))
DEFAULT_VIDEO_SAMPLE_FPS = float(os.getenv("AI_SERVER_VIDEO_SAMPLE_FPS", "10"))
MAX_VIDEO_SAMPLED_FRAMES = int(os.getenv("AI_SERVER_MAX_VIDEO_FRAMES", "180"))
TRACK_IOU_THRESHOLD = float(os.getenv("AI_SERVER_TRACK_IOU", "0.30"))
API_KEY = os.getenv("AI_SERVER_API_KEY", "")

ROAD_CONDITION_LABELS = {"pothole", "crack", "unpaved_or_heavy_damage"}
