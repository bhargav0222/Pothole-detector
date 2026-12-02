# Automated AI Evidence Flow

Audit date: 2026-09-07.

## Purpose

This document records the fix for the AWS testing issue in which uploaded photos were stored as pending evidence but were not automatically sent to the private YOLOv12 service.

## Current temporary architecture

The mobile app uploads evidence to the public API. The API stores the file on its host, creates the pending report row, and starts a background HTTP request to the private AI EC2 service. The AI service remains private on port 8001; only the API EC2 host needs network access to it.

## Required server configuration

On the AWS API host, set these values in the production environment:

```env
AI_SERVICE_URL="http://172.31.26.131:8001/api/v1"
AI_SERVER_API_KEY="<same value accepted by the private AI service, if enabled>"
AI_REQUEST_TIMEOUT_MS="180000"
```

Do not expose port 8001 publicly. The AI security group should allow port 8001 only from the API server security group.

## Request and processing flow

```text
Mobile app
   |
   | POST /api/v1/uploads/evidence (multipart media + metadata)
   v
Public API :4000
   |
   | Save file and create pending record
   | Start background private-AI request
   v
Private YOLO service :8001
   |
   | /api/v1/detect/image or /api/v1/detect/video
   v
YOLOv12n result
   |
   | counts, confidence, severity, detections
   v
Public API database
   |
   | ai_result + report status updated
   v
Mobile app refreshes report/map data
```

The upload response is intentionally immediate and contains `analysis_state: "processing"`. AI analysis completes after the response. The client should refresh the report or map data rather than expecting the upload response itself to contain final detections.

## Deployment steps for the AWS API owner

Deploy the updated API source, then run:

```bash
npm ci
npx prisma generate
npx prisma migrate deploy
npm run build
pm2 restart pothole-api --update-env
```

Before mobile testing, run the private-AI health check from the API EC2 machine:

```bash
curl http://172.31.26.131:8001/api/v1/health
```

Expected response includes:

```json
{"status":"ok","model_ready":true}
```

Then upload one test image from the APK. Confirm the API logs contain `Private AI evidence analysis completed`, and confirm that the report’s `ai_result` is no longer null. If the log contains `Private AI evidence analysis failed`, check the AI URL, API key, security-group rule, file permissions, and the AI service logs.

## Important behavior

- A duplicate evidence item within the configured 12 m road radius is attached to the existing road issue and is not analyzed a second time.
- A new non-duplicate image is analyzed automatically.
- Videos use the private video endpoint and request summary output without returning every frame result to reduce response size.
- The mobile APK does not need a new endpoint for this fix. Once the AWS API is redeployed, the existing APK can test the automated flow.

## Scalable successor

The current background request is appropriate for temporary testing on one API host. For many concurrent users, upload the evidence to S3, publish an SQS job, and process it with autoscaled AI workers. Store status transitions such as `queued`, `processing`, `completed`, and `failed`, and have the mobile client poll or receive notifications. The private service and database must remain private behind security groups, and the public API should be placed behind HTTPS and an Application Load Balancer.
