# Road-Condition AI Server

This is a standalone FastAPI service for the Pothole Reporter mobile app and website. It accepts a road image or a sweep video plus optional GPS coordinates, runs YOLO inference, tracks repeated detections across sampled video frames, and returns JSON.

It is intentionally separate from `backend/src`: the existing Express backend remains responsible for accounts, reports, database data, and uploads. This service is responsible only for AI inference, so it can run locally now and later on an AWS GPU instance.

## Model selection

The active model is selected in this exact order:

1. `weights/best.pt` - trained YOLOv12s road-condition model from Colab.
2. `weights/yolo12s.pt` - base YOLOv12s model.

The base model is not trained to recognise road conditions. It is present only to prove the server and prepare fine-tuning. Do not connect the mobile app for production detection until `best.pt` has been installed and `/api/v1/model/status` reports `road_condition_trained: true`.

## Local run

```powershell
cd backend/ai_server
python -m pip install -r requirements.txt
Copy-Item .env.example .env
./run_local.ps1
```

The local API is available at `http://localhost:8001`, and interactive API testing is at `http://localhost:8001/docs`.

To test the service with the current YOLOv12n model before the YOLOv12s training finishes:

```powershell
$env:AI_SERVER_CUSTOM_MODEL_PATH = "C:\Users\bharg\Documents\pothole-reporter-main\backend\ai\weights\road_condition_yolov12n.pt"
./run_local.ps1
```

## API

`POST /api/v1/detect/image`

- Multipart fields: `file`, optional `latitude`, optional `longitude`, optional `include_debug_preview`.
- Returns boxes, classes, confidence, counts, visual severity score, GPS, and an optional boxed preview as base64.

`POST /api/v1/detect/video`

- Multipart fields: `file`, optional coordinates, `sample_fps` (default 10), `max_sampled_frames` (maximum 180), `include_frame_results`, `include_debug_preview`.
- Repeated boxes are associated into tracks so the final pothole count does not simply add every video frame.

`GET /api/v1/health` and `GET /api/v1/model/status` report readiness. `POST /api/v1/model/reload` loads a newly copied `best.pt` without a server restart.

Set `AI_SERVER_API_KEY` before putting the service on AWS. Then include the same value in the `X-API-Key` header for all private endpoints.

## Training package

Create the drive-ready folder once:

```powershell
./scripts/create_training_package.ps1
```

It creates `transferable_to_drive/yolov12s_road_condition_100ep` with the training code, the prepared 993 MB dataset, and the official YOLOv12s base weights. Upload that folder directly to Google Drive and follow [training_package/README.md](training_package/README.md).

## AWS deployment shape

Run this service on a GPU EC2 instance behind HTTPS. Keep the Node/Express backend on its own service, then have it call this private API. Store `best.pt` on an EBS volume or download it from a restricted S3 bucket at instance startup. The model reload endpoint lets you replace model versions without changing client code.
