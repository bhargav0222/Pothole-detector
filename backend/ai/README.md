# AI Pothole Detection

This folder contains the local pothole detection model used by the Express backend.

## Setup

Install Python dependencies on the backend server:

```bash
pip install -r ai/requirements.txt
```

The backend calls:

```bash
python ai/detect_json.py --model ai/weights/road_condition_yolov12n.pt --source path/to/image.jpg --conf 0.4
```

## Runtime Flow

1. The mobile app uploads a photo to `/api/v1/uploads/local`.
2. The mobile app submits a report to `/api/v1/reports`.
3. The Express backend creates a `pending` report.
4. The backend runs this AI model in the background.
5. If a pothole is detected, the report becomes `verified`; otherwise it becomes `rejected`.

## Environment Variables

```bash
AI_PYTHON_PATH=python
AI_MODEL_PATH=./ai/weights/road_condition_yolov12n.pt
AI_CONFIDENCE_THRESHOLD=0.4
AI_DETECTION_TIMEOUT_MS=120000
```
