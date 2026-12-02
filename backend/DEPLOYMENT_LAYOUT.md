# Deployment Layout

The project now has three deliberately separate server paths:

| Folder | Purpose | Database/media location | Model |
| --- | --- | --- | --- |
| `backend/laptop-server` | Same-Wi-Fi phone testing | Local SQLite and local disk | No AI processing |
| `backend/aws-api-server` | AWS packaging for the main Express API | AWS RDS and S3 | Calls AI later |
| `backend/aws-ai-yolov12n` | Deployable private FastAPI inference service | No database; returns JSON to API | Active YOLOv12n model |

The laptop server must never be uploaded to AWS. The AWS AI package owns an `active.pt` model file. Replacing that one file with the trained YOLOv12s weight is the planned upgrade path.
