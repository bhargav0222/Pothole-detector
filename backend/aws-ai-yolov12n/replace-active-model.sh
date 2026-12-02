#!/usr/bin/env bash
set -euo pipefail

MODEL_PATH="${1:?Pass the trained .pt model path as the first argument}"
MODEL_VERSION="${2:-YOLOv12s road condition}"
SERVICE_ROOT="/opt/pothole-ai"

test -f "$MODEL_PATH"
install -m 640 "$MODEL_PATH" "$SERVICE_ROOT/weights/active.pt"
printf '{\n  "model": "%s",\n  "updated_at": "%s"\n}\n' "$MODEL_VERSION" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$SERVICE_ROOT/model-version.json"
systemctl restart pothole-ai
systemctl --no-pager --full status pothole-ai
