# Remaining Work

This file tracks features that are intentionally not complete yet. The mobile app now captures raw photos or road videos with synchronized GPS/motion metadata and queues them for upload. Server-side YOLOv12s processing and production infrastructure are the next major phase.

## 1. Backend And AWS

- [ ] Provision the AWS environment: private S3 evidence bucket, PostgreSQL with PostGIS, API service, background worker, monitoring, backups, and secrets management.
- [ ] Set `EXPO_PUBLIC_API_URL` for production builds.
- [x] Add an authenticated raw-evidence API contract for photos, videos, and synchronized metadata.
- [ ] Replace local evidence storage with signed, resumable object-storage uploads.
- [x] Add a retry-safe mobile evidence queue with delete-after-acknowledgement behavior.
- [ ] Store road-survey paths, coverage geometry, pothole coordinates, confidence, severity, timestamps, and evidence-image keys.
- [ ] Publish new reports to the mobile map and admin website immediately after a successful upload.

## 2. Privacy And Evidence Processing

- [ ] Blur faces and vehicle number plates on-device before uploading evidence images.
- [ ] Remove unnecessary EXIF metadata from evidence images before upload.
- [ ] Define encrypted on-device evidence retention and cleanup rules for queued or failed uploads.
- [ ] Add server-side image validation and malware/content scanning.

## 3. Duplicate And Coverage Rules

- [ ] Enforce the five-metre duplicate rule for single-pothole reports on the server.
- [ ] Implement road-survey priority over single-pothole reports inside the surveyed-road coverage buffer.
- [ ] Apply the three-metre gap rule between a road-survey coverage record and a new single-pothole report.
- [ ] Decide whether duplicate blocking ends when a report is marked `tendered` or `fixed`. The current recommendation is `fixed`.
- [ ] Match road paths to actual road geometry before drawing coverage lines on the public map.

## 4. Server AI

- [ ] Correct the three-class dataset mapping by removing `Striping` from `unpaved_or_heavy_damage`.
- [ ] Add more examples for the underrepresented `unpaved_or_heavy_damage` class.
- [ ] Fine-tune and evaluate YOLOv12s at 640 px on the corrected dataset.
- [ ] Build a background worker that processes received evidence packages.
- [ ] Extract selected video frames with reliable presentation timestamps.
- [ ] Interpolate each frame timestamp against the uploaded GPS timeline.
- [ ] Add multi-object tracking so the same pothole is not counted repeatedly across frames.
- [ ] Select the sharpest evidence frame for every tracked pothole.
- [ ] Calibrate confidence and severity thresholds using field-test data from Andhra Pradesh.
- [ ] Add server-side re-checking for suspicious or low-confidence reports.

## 5. Citizen Accounts And Security

- [x] Replace the Aadhaar development screen with mobile-number/password login, registration, editable profile, and password change.
- [x] Add citizen profile fields for state, district, and city or village.
- [ ] Deploy the authentication server and configure `EXPO_PUBLIC_API_URL` in production builds.
- [ ] Add mobile OTP account recovery after an SMS provider is selected.
- [ ] Add an account-reputation and suspension workflow for confirmed false reports, including admin reasons and an appeal record.

## 6. Government Admin Website

- [ ] Build role-based admin login.
- [ ] Create a verification dashboard showing report evidence, route, GPS quality, AI confidence, and citizen report history.
- [ ] Allow admins to verify, edit, merge, reject, tender, and mark potholes fixed.
- [ ] Add audit logs for every admin action and account suspension.
- [ ] Add public-map status layers for `unverified`, `verified`, `tendered`, and `fixed` reports.

## 7. Map And Directory Expansion

- [ ] Connect the Andhra Pradesh local directory to the production administrative-area database.
- [ ] Add server-provided administrative boundaries and village/mandal search data.
- [ ] Add road coverage lines with severity colours and distinct single-pothole markers.
- [ ] Expand beyond Andhra Pradesh only after the server directory and map rules are tested.

## 8. Testing And Release

- [ ] Test photo/video capture, GPS synchronization, and upload retry on low-end Android phones.
- [ ] Test in bright sunlight, rain, shadows, wet roads, unpaved roads, moving traffic, and poor network conditions.
- [ ] Measure capture battery drain, device temperature, crash rate, video size, and upload time.
- [ ] Test privacy blurring, duplicate rules, retry uploads, report moderation, and map refresh end to end.
- [ ] Prepare privacy policy, consent text, data-retention policy, security review, and government deployment documentation.
