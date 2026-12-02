# Mobile Raw Evidence Architecture

## Purpose

The mobile app is a lightweight evidence-collection client. It does not perform AI inference. YOLOv12s will run later in a server worker where the model can be upgraded without rebuilding the APK.

## Navigation

```text
Login -> Map Home -> Report | My Reports
                         -> Single Photo | Whole Road Video
```

The map is the authenticated root screen. Its fixed bottom navigation exposes Report and My Reports. Map remains the root view and does not need a redundant Map button.

## Single Photo Package

The app captures one JPEG and one high-accuracy GPS sample:

```json
{
  "mode": "single",
  "startedAt": "ISO-8601",
  "endedAt": "ISO-8601",
  "locationTrack": [{
    "elapsedMs": 0,
    "latitude": 0,
    "longitude": 0,
    "accuracy": 0,
    "altitude": null,
    "heading": null,
    "speed": null
  }],
  "motionTrack": []
}
```

## Whole Road Package

The app records a 480p video while the citizen is moving. It allows five seconds to begin, then automatically stops after three continuous seconds without meaningful GPS or accelerometer movement. A capture that never begins moving is discarded. The user can still stop manually. GPS and motion samples use the recording start as a common clock:

```text
video frame time t
  -> find GPS samples immediately before and after t
  -> interpolate latitude and longitude for t
  -> attach the resulting coordinate to server detections from that frame
```

GPS samples include `elapsedMs`, UTC time, latitude, longitude, accuracy, altitude, heading, and speed. Accelerometer and gyroscope samples use the same `elapsedMs` timeline.

## Local Retention

Camera output starts in temporary storage. When Send is pressed, it is copied into the app's persistent `pending-evidence` directory and added to an AsyncStorage queue. The file is deleted only after the server acknowledges it. Failed uploads retry when the map becomes active and internet is available.

## Upload Contract

```text
POST /api/v1/uploads/evidence
Authorization: Bearer <access token>
Content-Type: multipart/form-data

media: JPEG or MP4
metadata: JSON string using schemaVersion 1
```

The backend validates mode/media consistency, ordered timelines, coordinates, and timestamps. It stores the media plus a JSON sidecar, creates the citizen's pending report-history record, and returns `evidence_id`, `report_id`, `media_key`, `metadata_key`, and `status`.

## Report History

My Reports combines evidence still queued on the phone with the authenticated citizen's uploaded server records. Statuses are Waiting to send, Under review, Verified, Rejected, and Fixed.

## Server AI Phase

The future YOLOv12s worker will:

1. Read a received evidence package.
2. Run detection on the photo or selected video frames.
3. Map each video detection time to an interpolated route coordinate.
4. Track repeated detections so one pothole is not counted many times.
5. Store pothole points, road-condition geometry, confidence, and severity.
6. Publish accepted results to the map overlay.
