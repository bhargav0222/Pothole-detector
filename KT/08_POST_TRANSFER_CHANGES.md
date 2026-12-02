# Post-Transfer Change Log

Audit date: 2026-09-06. This document records changes made after the original KT package was created.

## 1. AWS endpoint changed

The mobile configuration was changed from the temporary API address to the AWS Elastic IP:

```env
EXPO_PUBLIC_API_URL=http://32.199.22.201:4000/api/v1
```

Updated files:
- `mobile/.env`
- `mobile/eas.json`

The website is intentionally not included in this change set.

## 2. Single-device authentication added

The original implementation invalidated only the stored refresh token. The backend now also invalidates existing access tokens when a new login occurs.

Implementation:
- Added `users.session_version` to `backend/prisma/schema.prisma`.
- Added migration `20260906000000_add_single_device_sessions`.
- Added `sessionVersion` to JWT payloads.
- Authentication middleware checks the database session version on every protected request.
- Login increments the session version.
- Logout, password change, and password reset increment the session version.
- A previous device receives HTTP 401 after another device logs in.

The same change was applied to:
- `transferable_to_aws_server/api`
- `backend/aws-api-server/release`

## 3. Mobile session handling updated

`mobile/App.tsx` now clears local credentials and returns to login when refresh fails, which covers the case where another device has superseded the session.

## 4. Verification completed

- Backend TypeScript build: passed.
- Backend tests: 17 passed.
- Mobile TypeScript check: passed.
- Local Android release APK build: passed.

APK artifact:
- Path: `mobile/android/app/build/outputs/apk/release/app-release.apk`
- Size: 82,921,264 bytes
- SHA-256: `53962B1402D31AC0A61FBF35939E29CDC5454253D7CE326DD3A78EF727F88D62`

## 5. AWS deployment action required

The AWS API must deploy the updated backend and run:

```bash
npx prisma migrate deploy
```

Then restart the API service. Existing users may need to sign in again after deployment.

## 6. Current limitation

The APK currently uses direct HTTP to the Elastic IP for integration testing. It is not the preferred public-production configuration. Before broad distribution, use an HTTPS API domain or load balancer and rebuild the APK with the HTTPS URL.

## 7. Fresh-AI continuation instructions

The next AI should read this file after `AI_HANDOFF.md` and verify:
1. The AWS API code contains the session-version migration and validation.
2. The deployed API returns HTTP 200 from `/api/health`.
3. A real phone can register, log in, upload evidence, create a report, receive AI validation, and load the map.
4. A second login invalidates the first device.
5. Any new API URL is updated in `mobile/.env` and `mobile/eas.json` before rebuilding.

## 8. Automatic private-AI evidence processing

The evidence upload route now starts private YOLO analysis automatically after the API stores a new image or video. The mobile app does not need a second AI request, webhook, or manual review step.

Updated files:
- `backend/src/routes/localUploads.ts`
- `backend/src/services/privateAiService.ts`
- `transferable_to_aws_server/api/src/routes/localUploads.ts`
- `transferable_to_aws_server/api/src/services/privateAiService.ts`
- `backend/aws-api-server/release/src/routes/localUploads.ts`
- `backend/aws-api-server/release/src/services/privateAiService.ts`

Runtime flow:
1. The mobile client uploads evidence to `POST /api/v1/uploads/evidence`.
2. The API saves the file and creates the pending database record.
3. For a non-duplicate road issue, the API calls the private service at `AI_SERVICE_URL`.
4. The private service receives the image or video at `/api/v1/detect/image` or `/api/v1/detect/video`.
5. The API converts the returned class counts, confidence, severity, and detections into the stored `ai_result` and road-analysis fields.
6. The mobile client reads the updated report/map data later; the initial upload response is intentionally asynchronous and reports `analysis_state: "processing"`.

Required AWS API environment values:
```env
AI_SERVICE_URL="http://172.31.26.131:8001/api/v1"
AI_SERVER_API_KEY="replace-with-the-same-key-configured-on-the-private-AI-service"
AI_REQUEST_TIMEOUT_MS="180000"
```

Deployment checklist for the AWS API host:
```bash
npm ci
npx prisma generate
npx prisma migrate deploy
npm run build
pm2 restart pothole-api --update-env
```

Verify from the API EC2 instance that `GET http://172.31.26.131:8001/api/v1/health` returns `status: "ok"` and `model_ready: true`. After one mobile upload, check API logs for `Private AI evidence analysis completed` and confirm the corresponding database row receives `ai_result`. A duplicate within the configured 12 m road radius is intentionally attached to the existing road issue and skipped for a second analysis.

This is the temporary single-API-host automation. For larger deployments, replace the background request with S3 event/SQS processing and dedicated AI workers as described in `09_TEMPORARY_AND_SCALABLE_DEPLOYMENT.md`.
