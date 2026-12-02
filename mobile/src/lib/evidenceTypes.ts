export type EvidenceMode = 'single' | 'road';

export interface EvidenceLocationSample {
  elapsedMs: number;
  capturedAt: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  altitude: number | null;
  heading: number | null;
  speed: number | null;
}

export interface EvidenceMotionVector {
  x: number;
  y: number;
  z: number;
}

export interface EvidenceMotionSample {
  elapsedMs: number;
  capturedAt: string;
  accelerometer?: EvidenceMotionVector;
  gyroscope?: EvidenceMotionVector;
}

export interface EvidenceMotionHold {
  startedElapsedMs: number;
  endedElapsedMs?: number;
}

export interface AnnotationPoint {
  /** Normalised 0–1 relative to photo width */
  normX: number;
  /** Normalised 0–1 relative to photo height */
  normY: number;
}

export interface EvidenceMetadata {
  schemaVersion: 1;
  captureId: string;
  mode: EvidenceMode;
  startedAt: string;
  endedAt: string;
  durationMs: number;
  locationTrack: EvidenceLocationSample[];
  motionTrack: EvidenceMotionSample[];
  motionHolds?: EvidenceMotionHold[];
  captureEndReason?: 'manual' | 'stationary';
  movementDetected?: boolean;
  /** Feature 4: User-drawn annotation strokes on the photo (single mode only) */
  annotationPaths?: AnnotationPoint[][];
  /** Feature 5: User-rated severity: 1=Small dip, 2=Wheel damage risk, 3=Dangerous crater */
  userSeverity?: 1 | 2 | 3;
}

export interface PendingEvidence {
  id: string;
  userId?: string;
  mode: EvidenceMode;
  mediaUri: string;
  mediaName: string;
  mediaType: 'image/jpeg' | 'video/mp4';
  createdAt: string;
  metadata: EvidenceMetadata;
}
