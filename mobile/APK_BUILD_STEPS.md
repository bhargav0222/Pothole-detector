# Android APK Build Steps

This mobile app is an Expo React Native app. Use the EAS cloud build path for the easiest APK, or the local Gradle path if Android Studio/JDK are installed.

## 1. Backend First

The APK must point to a running backend API.

For production or real phone testing, deploy the backend and use:

```bash
https://your-backend-domain.com/api/v1
```

For Android emulator testing with the backend running on this computer:

```bash
http://10.0.2.2:4000/api/v1
```

For physical phone testing on the same Wi-Fi, use your computer LAN IP:

```bash
http://YOUR_COMPUTER_IP:4000/api/v1
```

## 2. Install Mobile Dependencies

```bash
cd mobile
npm ci
```

If PowerShell blocks `npm`, use:

```bash
npm.cmd ci
```

## 3. Recommended: Build APK With Expo EAS

Log in once:

```bash
npx eas-cli@latest login
```

Create/link the Expo project:

```bash
npx eas-cli@latest build:configure
```

Update `eas.json` and replace:

```bash
https://your-backend-domain.com/api/v1
```

with your real backend API URL.

Build the APK:

```bash
npx eas-cli@latest build --platform android --profile preview
```

When the build finishes, Expo gives you a download link for the `.apk`.

## 4. Alternative: Build Local Debug APK

Requires Java JDK and Android Studio/Android SDK installed.

Generate native Android files:

```bash
npx expo prebuild --platform android
```

Build the debug APK:

```bash
cd android
.\gradlew.bat assembleDebug
```

The APK will be created at:

```bash
mobile/android/app/build/outputs/apk/debug/app-debug.apk
```

## 5. Install APK On Android Device

Enable "Install unknown apps" on the Android device, then transfer and open the APK.

For emulator:

```bash
adb install mobile/android/app/build/outputs/apk/debug/app-debug.apk
```

