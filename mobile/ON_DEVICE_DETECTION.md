# On-Device Pothole Detection

This mobile build runs pothole detection directly on the phone. It does not need the backend server for detection.

## What changed

- The YOLO model was exported to ONNX.
- The ONNX model is bundled at `assets/models/pothole_nano_best.onnx`.
- The app opens directly to a detector screen.
- Camera/gallery photos are resized, converted to a tensor, and passed to ONNX Runtime inside the app.

## Run locally

```bash
cd mobile
npm ci
npx expo prebuild --platform android
cd android
.\gradlew.bat assembleDebug
```

The APK will be created at:

```bash
mobile/android/app/build/outputs/apk/debug/app-debug.apk
```

## Requirement

Local APK builds require Java JDK and Android SDK. If `JAVA_HOME is not set`, install Android Studio or a JDK, then rerun the Gradle build.

## Cloud APK option

```bash
cd mobile
npx eas-cli@latest login
npx eas-cli@latest build --platform android --profile preview
```

