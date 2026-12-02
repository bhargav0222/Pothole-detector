# Live Road Issue Registry

The database, not a coordinate file, is the source of truth for map markers.

## Tables

- `potholes`: every submitted image or video and its GPS/motion metadata. This is retained as evidence.
- `road_issues`: one canonical, active road issue used by the app and website map.

Each `road_issues` record holds the coordinate, condition, severity score, detected count, confidence, AI model version, latest analysis, and number of supporting reports.

## Deduplication flow

1. The mobile app uploads a video and a GPS track.
2. The API saves the evidence report first.
3. It searches for an active `road_issues` marker within `ROAD_ISSUE_DEDUP_RADIUS_METERS` (12 m by default).
4. A nearby existing issue makes the new report supporting evidence. AI processing is skipped and the canonical marker's evidence count and last-seen date are updated.
5. If no issue is nearby, the private AI service analyses the video and posts the result to `POST /api/v1/webhooks/ml-validation` using `X-API-Key: ML_WEBHOOK_SECRET`.
6. A positive result creates or updates `road_issues`. A good-road result is stored on the report but creates no map marker.

Exact GPS equality must not be used: phones commonly vary by several metres at the same pothole.

## AI callback body

```json
{
  "report_id": "UUID",
  "is_valid": true,
  "confidence_score": 0.91,
  "condition": "pothole",
  "severity_score": 72,
  "estimated_pothole_count": 2,
  "model_version": "road-condition-yolov12n",
  "details": { "frame_count": 50 }
}
```

Allowed `condition` values are `pothole`, `crack`, and `unpaved_or_heavy_damage`.

## Map clients

`GET /api/v1/map/reports` now reads `road_issues`, so both mobile and website show one updated marker per physical issue rather than every uploaded video. The response includes `condition`, `severity_score`, `pothole_count`, `confidence`, and `evidence_count`.

## Deployment

Apply the Prisma migration before deploying this API version:

```powershell
npx prisma migrate deploy
```

Keep `ML_WEBHOOK_SECRET` only in AWS Secrets Manager or Parameter Store. The FastAPI AI service uses it to call the API over the private network; mobile apps never receive it.
