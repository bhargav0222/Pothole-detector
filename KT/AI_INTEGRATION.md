# AI Integration

## Local subprocess path
`backend/src/services/aiDetectionService.ts` resolves local upload paths, invokes `backend/ai/detect_json.py`, passes model/source/confidence, and applies a binary report decision: pothole detected -> verified; otherwise rejected. Failures are logged. This legacy path does not necessarily persist the complete detector JSON into `ai_result`.

## Standalone service
`backend/ai_server/app/main.py` exposes image and video detection, health, model status, and protected reload. `detector.py` uses Ultralytics prediction at 640 pixels, clamps boxes, and for video samples frames and applies same-label IoU tracking. Severity is a visual heuristic based on confidence/normalized area, not physical depth.

## Internal webhook
`POST /api/v1/webhooks/ml-validation` accepts an API-key-protected result. With condition, severity, and count it records road analysis; otherwise it updates report status and may generate a tender. The AWS package is a deployment-oriented variant, not proof of a live cloud connection.
