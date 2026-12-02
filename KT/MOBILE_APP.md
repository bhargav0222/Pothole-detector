# Mobile App

Expo/React Native app in `mobile`. `App.tsx` uses a native stack with login, reporting mode, evidence capture, map, reports, and profile screens. Evidence capture uses Expo Camera, Location, device sensors, AsyncStorage, and NetInfo. Single evidence uploads one image; road mode records video plus GPS/motion metadata. Offline evidence is queued and retried through `evidenceQueue.ts`.

The mobile app calls `/auth`, `/uploads/evidence`, `/reports`, and `/map` endpoints through `mobile/src/lib`. Authentication uses `EXPO_PUBLIC_API_URL`; missing configuration activates a development fallback path.
