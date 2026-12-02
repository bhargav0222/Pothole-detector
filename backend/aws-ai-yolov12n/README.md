# AWS YOLOv12n AI Service

This is a self-contained AWS upload package for the current three-class YOLOv12n road-condition model. It is not connected directly to the mobile app. The Express API calls it privately after the main AWS API is ready.

## Contents

- `app/` - FastAPI image/video detection API
- `weights/active.pt` - current YOLOv12n model
- `model-version.json` - active model identity
- `pothole-ai.service` - Ubuntu systemd service
- `replace-active-model.sh` - future YOLOv12s swap command

## First AWS deployment

1. Copy this folder to `/opt/pothole-ai` on the private AI EC2 instance.
2. Run `python3 -m venv .venv` and `.venv/bin/pip install -r requirements.txt`.
3. Copy `.env.example` to `.env`, set a real `AI_SERVER_API_KEY`, and use the EC2 private IP in the Express API configuration.
4. Copy `pothole-ai.service` to `/etc/systemd/system/pothole-ai.service`.
5. Run `sudo systemctl daemon-reload && sudo systemctl enable --now pothole-ai`.
6. Verify locally on EC2: `curl http://127.0.0.1:8001/api/v1/health`.

The security group must allow port 8001 only from the main API EC2 security group, never directly from the internet.

## YOLOv12s upgrade later

Copy the trained YOLOv12s `best.pt` to the AI EC2, then run:

```bash
sudo /opt/pothole-ai/replace-active-model.sh /path/to/best.pt "YOLOv12s road condition"
```

The server URL, endpoints, application code, and mobile app do not change. Only `weights/active.pt` changes.
