# Application Flow Audit

Audit date: 24 July 2026

## Current Mobile Flow

1. Mobile startup restores the citizen session or displays login.
2. Citizens register or sign in with a mobile number and password; a successful login opens the online Andhra Pradesh map directly.
3. The map profile icon opens editable personal and home-area details, password change, and sign out.
4. The fixed bottom navigation contains Report and My Reports.
5. Report opens a visual choice between one-pothole photo capture and whole-road video capture.
6. A photo report stores one high-accuracy coordinate with capture time and GPS quality.
7. A road report records video while collecting ordered GPS samples and 10 Hz motion samples on the same elapsed-millisecond timeline. It stops after 3 continuous stationary seconds and discards captures that never begin moving.
8. Send copies the evidence into the retry-safe app directory before attempting upload.
9. A successful server acknowledgement deletes the local copy. Failed uploads remain queued and retry whenever the map regains focus with internet.
10. The server stores the media and a validated JSON metadata sidecar. Server-side YOLO processing will be added later.
11. My Reports merges retry-queued phone evidence with the citizen's server history and current status.
12. The map loads OpenStreetMap tiles and overlays server reports when `EXPO_PUBLIC_API_URL` is configured.

## Removed From Mobile

- Bundled YOLOv12n and pothole-nano ONNX models.
- `onnxruntime-react-native` and image preprocessing dependencies.
- AI warm-up, frame extraction, local bounding-box inference, and local severity calculation.
- Obsolete live-detector, sweep-detector, model-adapter, and geometry/tracking code.
- The separate Report/Map home-selection screen.

## Verified

- Mobile TypeScript check passes.
- Expo configuration contains no ONNX plugin.
- Android native project contains no ONNX package or Gradle dependency.
- Backend TypeScript build passes.
- Backend tests pass: 17/17, including citizen account and raw evidence validation.
- Mobile and backend production dependency audits report zero known vulnerabilities.
- Android release APK builds successfully for API 24 and newer.
- APK inspection finds no ONNX models or ONNX native libraries.
- APK size decreased from approximately 145 MB to 79 MB.

## Physical Device Check

Version 1.3.0 was installed on the connected Moto device before its USB connection ended. The release build and automated checks completed without native or React Native errors.
