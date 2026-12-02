import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Image,
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import Svg, { Polyline } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as FileSystem from 'expo-file-system/legacy';
import * as Location from 'expo-location';
import {
  Accelerometer,
  AccelerometerMeasurement,
  Gyroscope,
  GyroscopeMeasurement,
} from 'expo-sensors';
import {
  AlertTriangle,
  BookmarkCheck,
  Camera,
  Check,
  ChevronLeft,
  CloudOff,
  CloudUpload,
  Flame,
  MapPin,
  Move,
  Pause,
  Pencil,
  RotateCcw,
  Route,
  Square,
  Trash2,
  Video,
  XCircle,
} from 'lucide-react-native';
import { modern, radii, typography } from '../constants/theme';
import { CitizenSession } from '../lib/citizenSession';
import { createPendingEvidence } from '../lib/evidenceQueue';
import {
  AnnotationPoint,
  EvidenceLocationSample,
  EvidenceMetadata,
  EvidenceMode,
  EvidenceMotionHold,
  EvidenceMotionSample,
} from '../lib/evidenceTypes';
import { uploadPendingEvidence } from '../lib/evidenceUpload';
import { getMapReports } from '../lib/mapApi';

type CaptureState = 'idle' | 'recording' | 'review' | 'saving' | 'complete';
type MovementState = 'waiting' | 'moving' | 'still';

const MOTION_HOLD_DELAY_MS = 1500;
const ACCELERATION_MOVEMENT_THRESHOLD = 0.1;
const GYROSCOPE_MOVEMENT_THRESHOLD = 0.18;
const PERSISTED_MOTION_SAMPLE_INTERVAL_MS = 500;

function distanceMeters(
  first: { latitude: number; longitude: number },
  second: { latitude: number; longitude: number }
) {
  const earthRadius = 6_371_000;
  const toRadians = (degrees: number) => degrees * Math.PI / 180;
  const latitudeDelta = toRadians(second.latitude - first.latitude);
  const longitudeDelta = toRadians(second.longitude - first.longitude);
  const firstLatitude = toRadians(first.latitude);
  const secondLatitude = toRadians(second.latitude);
  const haversine = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(firstLatitude) * Math.cos(secondLatitude) * Math.sin(longitudeDelta / 2) ** 2;
  return 2 * earthRadius * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

interface EvidenceCaptureScreenProps {
  navigation: { goBack: () => void; popToTop: () => void };
  route: { params: { mode: EvidenceMode } };
  session: CitizenSession;
}

function makeCaptureId() {
  return `capture-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function locationSample(
  location: Location.LocationObject,
  recordingStartedAt: number
): EvidenceLocationSample {
  return {
    elapsedMs: Math.max(0, Math.round(location.timestamp - recordingStartedAt)),
    capturedAt: new Date(location.timestamp).toISOString(),
    latitude: location.coords.latitude,
    longitude: location.coords.longitude,
    accuracy: location.coords.accuracy,
    altitude: location.coords.altitude,
    heading: location.coords.heading,
    speed: location.coords.speed,
  };
}

export function EvidenceCaptureScreen({
  navigation,
  route,
  session,
}: EvidenceCaptureScreenProps) {
  const mode = route.params.mode;
  const cameraRef = useRef<CameraView | null>(null);
  const locationSubscriptionRef = useRef<Location.LocationSubscription | null>(null);
  const sensorSubscriptionsRef = useRef<Array<{ remove: () => void }>>([]);
  const latestAccelerometerRef = useRef<AccelerometerMeasurement | undefined>(undefined);
  const latestGyroscopeRef = useRef<GyroscopeMeasurement | undefined>(undefined);
  const locationTrackRef = useRef<EvidenceLocationSample[]>([]);
  const motionTrackRef = useRef<EvidenceMotionSample[]>([]);
  const motionHoldsRef = useRef<EvidenceMotionHold[]>([]);
  const recordingStartedAtRef = useRef(0);
  const isRecordingRef = useRef(false);
  const previewUriRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  const stationaryMonitorRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastMovementAtRef = useRef(0);
  const lastStoredMotionAtRef = useRef(0);
  const movementDetectedRef = useRef(false);
  const currentMotionHoldRef = useRef<EvidenceMotionHold | null>(null);
  const lastGpsMovementRef = useRef<{ latitude: number; longitude: number; accuracy: number | null } | null>(null);
  const pendingFingerprintRef = useRef<string | null>(null);
  const { height: screenHeight, width: screenWidth } = useWindowDimensions();
  const isFocused = useIsFocused();
  const shutterFlashAnim = useRef(new Animated.Value(0)).current;

  const [permission, requestPermission] = useCameraPermissions();
  const [cameraReady, setCameraReady] = useState(false);
  const [captureState, setCaptureState] = useState<CaptureState>('idle');
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [metadata, setMetadata] = useState<EvidenceMetadata | null>(null);
  const [locationCount, setLocationCount] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [resultMessage, setResultMessage] = useState('');
  const [wasUploaded, setWasUploaded] = useState(false);
  const [uploadOutcome, setUploadOutcome] = useState<'duplicate' | 'verified' | 'rejected' | 'pending' | 'offline'>('pending');
  const [movementState, setMovementState] = useState<MovementState>('waiting');
  const movementStateRef = useRef<MovementState>('waiting');
  // Feature 2: Live GPS accuracy gauge state
  const [liveAccuracy, setLiveAccuracy] = useState<number | null>(null);

  // Feature 4: Photo annotation drawing state
  const drawnPathsRef = useRef<Array<Array<{ x: number; y: number }>>>([]);
  const currentStrokeRef = useRef<Array<{ x: number; y: number }>>([]);
  const [drawnPaths, setDrawnPaths] = useState<Array<Array<{ x: number; y: number }>>>([]);
  const [currentStroke, setCurrentStroke] = useState<Array<{ x: number; y: number }>>([]);
  const [isAnnotating, setIsAnnotating] = useState(false);
  const [photoLayout, setPhotoLayout] = useState<{ width: number; height: number }>({ width: 1, height: 1 });

  // Feature 5: User severity self-rating (1=Small, 2=Wheel risk, 3=Crater)
  const [userSeverity, setUserSeverity] = useState<1 | 2 | 3>(2);


  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        const { locationX, locationY } = evt.nativeEvent;
        const pt = { x: locationX, y: locationY };
        currentStrokeRef.current = [pt];
        setCurrentStroke([pt]);
      },
      onPanResponderMove: (evt) => {
        const { locationX, locationY } = evt.nativeEvent;
        const pt = { x: locationX, y: locationY };
        currentStrokeRef.current.push(pt);
        setCurrentStroke([...currentStrokeRef.current]);
      },
      onPanResponderRelease: () => {
        if (currentStrokeRef.current.length > 0) {
          drawnPathsRef.current.push([...currentStrokeRef.current]);
          setDrawnPaths([...drawnPathsRef.current]);
          currentStrokeRef.current = [];
          setCurrentStroke([]);
        }
      },
    })
  ).current;

  const clearAnnotations = () => {
    drawnPathsRef.current = [];
    currentStrokeRef.current = [];
    setDrawnPaths([]);
    setCurrentStroke([]);
  };

  const updateMovementState = (nextState: MovementState) => {
    if (movementStateRef.current === nextState) return;
    movementStateRef.current = nextState;
    setMovementState(nextState);
  };

  const closeMotionHold = (endedAt: number) => {
    if (!currentMotionHoldRef.current) return;
    currentMotionHoldRef.current.endedElapsedMs = Math.max(0, endedAt - recordingStartedAtRef.current);
    currentMotionHoldRef.current = null;
  };

  const registerMovement = () => {
    const now = Date.now();
    movementDetectedRef.current = true;
    lastMovementAtRef.current = now;
    closeMotionHold(now);
    updateMovementState('moving');
  };

  const stopTracking = () => {
    locationSubscriptionRef.current?.remove();
    locationSubscriptionRef.current = null;
    sensorSubscriptionsRef.current.forEach((subscription) => subscription.remove());
    sensorSubscriptionsRef.current = [];
    if (stationaryMonitorRef.current) clearInterval(stationaryMonitorRef.current);
    stationaryMonitorRef.current = null;
  };

  const removePreview = async () => {
    const uri = previewUriRef.current;
    previewUriRef.current = null;
    setPreviewUri(null);
    if (uri) await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
  };

  useEffect(() => {
    if (permission === null || permission.granted) return;
    void requestPermission();
  }, [permission, requestPermission]);

  // Feature 2: Watch live GPS accuracy before capturing (active only when screen is focused)
  useEffect(() => {
    if (!isFocused) {
      setLiveAccuracy(null);
      return;
    }
    let sub: Location.LocationSubscription | null = null;
    let active = true;
    void (async () => {
      try {
        const { status } = await Location.getForegroundPermissionsAsync();
        if (status === 'granted' && active) {
          sub = await Location.watchPositionAsync(
            { accuracy: Location.Accuracy.Balanced, timeInterval: 1500, distanceInterval: 1 },
            (loc) => {
              if (active) setLiveAccuracy(loc.coords.accuracy ?? null);
            }
          );
        }
      } catch {
        // ignore location preview error
      }
    })();
    return () => {
      active = false;
      sub?.remove();
    };
  }, [isFocused]);

  // Battery Optimization: Stop road recording / sensors if screen loses focus
  useEffect(() => {
    if (!isFocused && isRecordingRef.current) {
      stopRoadRecording();
    }
  }, [isFocused]);


  useEffect(() => {
    if (captureState !== 'recording') return;
    const timer = setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - recordingStartedAtRef.current) / 1000));
    }, 500);
    return () => clearInterval(timer);
  }, [captureState]);

  useEffect(() => () => {
    mountedRef.current = false;
    if (isRecordingRef.current) cameraRef.current?.stopRecording();
    stopTracking();
    const uri = previewUriRef.current;
    if (uri) void FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
  }, []);

  const requireLocation = async () => {
    const locationPermission = await Location.requestForegroundPermissionsAsync();
    if (locationPermission.status !== 'granted') {
      Alert.alert('Location needed', 'Location is required with every report.');
      return false;
    }
    return true;
  };

  const capturePhoto = async () => {
    if (!cameraReady || !cameraRef.current || captureState !== 'idle') return;
    if (!(await requireLocation())) return;

    // Trigger instant shutter flash animation (Capture Shutter UX)
    Animated.sequence([
      Animated.timing(shutterFlashAnim, {
        toValue: 0.85,
        duration: 70,
        useNativeDriver: true,
      }),
      Animated.timing(shutterFlashAnim, {
        toValue: 0,
        duration: 160,
        useNativeDriver: true,
      }),
    ]).start();

    setCaptureState('saving');
    try {
      const startedAt = Date.now();
      const [photo, position] = await Promise.all([
        cameraRef.current.takePictureAsync({
          quality: 0.86,
          skipProcessing: false,
          shutterSound: true,
        }),
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      ]);
      if (!photo?.uri) throw new Error('The photo was not captured.');

      // Security Phase 1: Mock GPS and coordinate sanity check
      if ((position as any).mocked) {
        throw new Error('Mock GPS detected. Spoofed or simulated locations are strictly prohibited.');
      }
      const lat = position.coords.latitude;
      const lon = position.coords.longitude;
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) {
        throw new Error('Invalid GPS coordinates received. Please wait for a satellite lock.');
      }

      const endedAt = Date.now();
      const captureId = makeCaptureId();
      const nextMetadata: EvidenceMetadata = {
        schemaVersion: 1,
        captureId,
        mode: 'single',
        startedAt: new Date(startedAt).toISOString(),
        endedAt: new Date(endedAt).toISOString(),
        durationMs: Math.max(1, endedAt - startedAt),
        locationTrack: [locationSample(position, startedAt)],
        motionTrack: [],
      };
      previewUriRef.current = photo.uri;
      setPreviewUri(photo.uri);
      setMetadata(nextMetadata);
      setLocationCount(1);
      setCaptureState('review');
    } catch (cause) {
      setCaptureState('idle');
      Alert.alert('Capture failed', cause instanceof Error ? cause.message : 'Could not capture the report.');
    }
  };

  const startMotionTracking = (startedAt: number) => {
    latestAccelerometerRef.current = undefined;
    latestGyroscopeRef.current = undefined;
    motionTrackRef.current = [];
    motionHoldsRef.current = [];
    currentMotionHoldRef.current = null;
    lastStoredMotionAtRef.current = 0;
    Accelerometer.setUpdateInterval(100);
    Gyroscope.setUpdateInterval(100);

    const accelerometer = Accelerometer.addListener((sample) => {
      latestAccelerometerRef.current = sample;
      if (!isRecordingRef.current) return;
      const magnitude = Math.sqrt(sample.x ** 2 + sample.y ** 2 + sample.z ** 2);
      if (Math.abs(magnitude - 1) >= ACCELERATION_MOVEMENT_THRESHOLD) {
        registerMovement();
      }
    });
    const gyroscope = Gyroscope.addListener((sample) => {
      latestGyroscopeRef.current = sample;
      const capturedAt = Date.now();
      const angularSpeed = Math.sqrt(sample.x ** 2 + sample.y ** 2 + sample.z ** 2);
      if (angularSpeed >= GYROSCOPE_MOVEMENT_THRESHOLD) registerMovement();
      if (capturedAt - lastStoredMotionAtRef.current < PERSISTED_MOTION_SAMPLE_INTERVAL_MS) return;
      lastStoredMotionAtRef.current = capturedAt;
      motionTrackRef.current.push({
        elapsedMs: Math.max(0, capturedAt - startedAt),
        capturedAt: new Date(capturedAt).toISOString(),
        accelerometer: latestAccelerometerRef.current
          ? {
              x: latestAccelerometerRef.current.x,
              y: latestAccelerometerRef.current.y,
              z: latestAccelerometerRef.current.z,
            }
          : undefined,
        gyroscope: {
          x: latestGyroscopeRef.current.x,
          y: latestGyroscopeRef.current.y,
          z: latestGyroscopeRef.current.z,
        },
      });
    });
    sensorSubscriptionsRef.current = [accelerometer, gyroscope];

    stationaryMonitorRef.current = setInterval(() => {
      if (!isRecordingRef.current) return;
      const now = Date.now();
      const stillFor = now - lastMovementAtRef.current;
      if (stillFor < MOTION_HOLD_DELAY_MS) return;
      updateMovementState('still');
      if (!currentMotionHoldRef.current) {
        const hold = { startedElapsedMs: Math.max(0, now - startedAt) };
        currentMotionHoldRef.current = hold;
        motionHoldsRef.current.push(hold);
      }
    }, 250);
  };

  const startRoadRecording = async () => {
    if (!cameraReady || !cameraRef.current || captureState !== 'idle') return;
    if (!(await requireLocation())) return;

    setCaptureState('saving');
    try {
      const initialLocation = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });

      // Security Phase 1: Mock GPS Check for road recording
      if ((initialLocation as any).mocked) {
        throw new Error('Mock GPS detected. Spoofed or simulated locations are strictly prohibited.');
      }
      const startedAt = Date.now();
      recordingStartedAtRef.current = startedAt;
      locationTrackRef.current = [locationSample(initialLocation, startedAt)];
      lastGpsMovementRef.current = {
        latitude: initialLocation.coords.latitude,
        longitude: initialLocation.coords.longitude,
        accuracy: initialLocation.coords.accuracy,
      };
      lastMovementAtRef.current = startedAt;
      movementDetectedRef.current = false;
      updateMovementState('waiting');
      setLocationCount(1);
      setElapsedSeconds(0);

      locationSubscriptionRef.current = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          timeInterval: 500,
          distanceInterval: 0.5,
        },
        (location) => {
          if (!isRecordingRef.current) return;
          if ((location as any).mocked) return; // Security: drop mock GPS samples
          const sample = locationSample(location, startedAt);
          locationTrackRef.current.push(sample);
          setLocationCount(locationTrackRef.current.length);
          const previous = lastGpsMovementRef.current;
          const measuredDistance = previous ? distanceMeters(previous, sample) : 0;
          const accuracyThreshold = Math.max(
            2.5,
            Math.min(8, ((previous?.accuracy || 5) + (sample.accuracy || 5)) * 0.35)
          );
          const gpsShowsMovement = (sample.speed !== null && sample.speed >= 0.35)
            || measuredDistance >= accuracyThreshold;
          if (gpsShowsMovement) {
            registerMovement();
            lastGpsMovementRef.current = {
              latitude: sample.latitude,
              longitude: sample.longitude,
              accuracy: sample.accuracy,
            };
            setMovementState('moving');
          }
        }
      );
      isRecordingRef.current = true;
      startMotionTracking(startedAt);
      setCaptureState('recording');

      const recording = await cameraRef.current.recordAsync();
      const endedAt = Date.now();
      isRecordingRef.current = false;
      stopTracking();
      if (!recording?.uri) throw new Error('The video was not recorded.');
      closeMotionHold(endedAt);

      const nextMetadata: EvidenceMetadata = {
        schemaVersion: 1,
        captureId: makeCaptureId(),
        mode: 'road',
        startedAt: new Date(startedAt).toISOString(),
        endedAt: new Date(endedAt).toISOString(),
        durationMs: Math.max(1, endedAt - startedAt),
        locationTrack: [...locationTrackRef.current],
        motionTrack: [...motionTrackRef.current],
        motionHolds: [...motionHoldsRef.current],
        captureEndReason: 'manual',
        movementDetected: movementDetectedRef.current,
      };
      if (!mountedRef.current) {
        await FileSystem.deleteAsync(recording.uri, { idempotent: true }).catch(() => undefined);
        return;
      }
      previewUriRef.current = recording.uri;
      setPreviewUri(recording.uri);
      setMetadata(nextMetadata);
      setCaptureState('review');
    } catch (cause) {
      isRecordingRef.current = false;
      stopTracking();
      if (mountedRef.current) {
        setCaptureState('idle');
        Alert.alert('Recording failed', cause instanceof Error ? cause.message : 'Could not record the road.');
      }
    }
  };

  const stopRoadRecording = () => {
    if (!isRecordingRef.current) return;
    cameraRef.current?.stopRecording();
  };

  const retake = async () => {
    await removePreview();
    clearAnnotations();
    setIsAnnotating(false);
    setUserSeverity(2);
    setMetadata(null);
    setLocationCount(0);
    setElapsedSeconds(0);
    setResultMessage('');
    setUploadOutcome('pending');
    updateMovementState('waiting');
    setCaptureState('idle');
  };

  const uploadEvidence = async () => {
    if (!previewUri || !metadata || captureState !== 'review') return;
    setCaptureState('saving');
    try {
      // Feature 4: normalize drawn paths to 0..1 coordinates
      const normalizedAnnotations: AnnotationPoint[][] = drawnPaths.map((stroke) =>
        stroke.map((pt) => ({
          normX: Math.max(0, Math.min(1, pt.x / (photoLayout.width || 1))),
          normY: Math.max(0, Math.min(1, pt.y / (photoLayout.height || 1))),
        }))
      );

      // Feature 5: attach userSeverity and annotations
      const payloadMetadata: EvidenceMetadata = {
        ...metadata,
        ...(metadata.mode === 'single' ? {
          userSeverity,
          ...(normalizedAnnotations.length > 0 ? { annotationPaths: normalizedAnnotations } : {}),
        } : {}),
      };

      // Check if location is within 15 meters of an already tagged pothole on the road map
      let isNearExistingPothole = false;
      const firstLoc = payloadMetadata.locationTrack[0];
      if (firstLoc && Number.isFinite(firstLoc.latitude) && Number.isFinite(firstLoc.longitude)) {
        try {
          const delta = 0.003; // ~300m search box
          const mapData = await getMapReports({
            south: firstLoc.latitude - delta,
            north: firstLoc.latitude + delta,
            west: firstLoc.longitude - delta,
            east: firstLoc.longitude + delta,
          });
          if (mapData?.reports?.length) {
            isNearExistingPothole = mapData.reports.some(
              (p) => distanceMeters(firstLoc, { latitude: Number(p.latitude), longitude: Number(p.longitude) }) <= 15
            );
          }
        } catch {
          // ignore map check error
        }
      }

      const pending = await createPendingEvidence(previewUri, payloadMetadata, session?.user?.id);
      previewUriRef.current = null;
      setPreviewUri(null);
      const result = await uploadPendingEvidence(pending, session);
      setWasUploaded(result.sent);
      if (result.sent) {
        const isDuplicate = result.is_duplicate !== undefined
          ? Boolean(result.is_duplicate)
          : result.deduplicationState === 'reused';
        if (isDuplicate) {
          setUploadOutcome('duplicate');
          setResultMessage('Pothole already on record · Matched existing road pin and added as supporting verification.');
        } else if (result.status === 'verified') {
          setUploadOutcome('verified');
          setResultMessage('New pothole verified — Added as a new pin to the active road map.');
        } else if (result.status === 'rejected') {
          setUploadOutcome('rejected');
          setResultMessage('Analysis complete — No road damage detected in uploaded photo.');
        } else {
          setUploadOutcome('pending');
          setResultMessage('Sent to server — AI is evaluating damage & deduplicating on AWS.');
        }
      } else {
        setUploadOutcome('offline');
        setResultMessage(result.reason || 'Saved on device — will automatically upload once network is restored.');
      }

      setCaptureState('complete');
    } catch (cause) {
      setCaptureState('review');
      Alert.alert('Could not save report', cause instanceof Error ? cause.message : 'Try again.');
    }
  };

  const title = mode === 'single' ? 'One pothole' : 'Whole road';
  const isBusy = captureState === 'saving';
  const compactScreen = screenHeight < 720 || screenWidth > screenHeight;
  const cameraMinHeight = compactScreen ? 280 : 360;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.topBar}>
        <TouchableOpacity
          accessibilityLabel="Back"
          style={styles.backButton}
          onPress={navigation.goBack}
          disabled={captureState === 'recording' || isBusy}
        >
          <ChevronLeft size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <View style={styles.heading}>
          <Text style={styles.title}>{title}</Text>
          <View style={styles.modeLine}>
            {mode === 'single' ? <Camera size={16} color={modern.primary} /> : <Route size={16} color={modern.primary} />}
            <Text style={styles.modeText}>{mode === 'single' ? 'Photo + GPS' : 'Video + GPS track'}</Text>
          </View>
        </View>
      </View>

      {isFocused && captureState !== 'review' && captureState !== 'complete' && (
        <View style={[styles.cameraShell, { minHeight: cameraMinHeight }]}> 
          {permission?.granted ? (
            <CameraView
              ref={cameraRef}
              style={styles.camera}
              facing="back"
              mode={mode === 'single' ? 'picture' : 'video'}
              mute
              videoQuality="480p"
              animateShutter
              onCameraReady={() => setCameraReady(true)}
              onMountError={() => setCameraReady(false)}
            />
          ) : (
            <TouchableOpacity style={styles.permissionPanel} onPress={() => void requestPermission()}>
              <Camera size={52} color={modern.primary} />
              <Text style={styles.permissionText}>Allow camera</Text>
            </TouchableOpacity>
          )}

          {/* Shutter flash overlay for instant visual capture feedback (Capture Shutter UX) */}
          <Animated.View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFillObject,
              {
                backgroundColor: '#FFFFFF',
                opacity: shutterFlashAnim,
                zIndex: 99,
              },
            ]}
          />
          {captureState === 'recording' && (
            <>
              <View style={styles.recordingBadge}><View style={styles.recordingDot} /><Text style={styles.recordingTime}>{elapsedSeconds}s</Text></View>
              <View style={[styles.gpsBadge, movementState === 'still' && styles.stillBadge]}>
                {movementState === 'moving' ? <Move size={18} color="#FFFFFF" /> : <Pause size={18} color="#FFFFFF" />}
                <Text style={styles.gpsCount}>{movementState === 'moving' ? 'Moving' : movementState === 'still' ? 'Held' : 'Ready'}</Text>
              </View>
            </>
          )}
          {captureState === 'idle' && (
            <View
              style={[
                styles.accuracyBadge,
                liveAccuracy !== null && liveAccuracy <= 10
                  ? styles.accuracyHigh
                  : liveAccuracy !== null && liveAccuracy <= 25
                  ? styles.accuracyGood
                  : styles.accuracyCalibrating,
              ]}
            >
              <MapPin size={12} color="#FFFFFF" />
              <Text style={styles.accuracyText}>
                {liveAccuracy !== null
                  ? `GPS: ±${Math.round(liveAccuracy)}m · ${liveAccuracy <= 10 ? 'High' : liveAccuracy <= 25 ? 'Good' : 'Calibrating'}`
                  : 'GPS: Locating...'}
              </Text>
            </View>
          )}
        </View>
      )}

      {captureState === 'review' && metadata && (
        <View style={styles.review}>
          {mode === 'single' && previewUri ? (
            <View
              style={styles.photoContainer}
              onLayout={(e) => {
                const { width, height } = e.nativeEvent.layout;
                setPhotoLayout({ width, height });
              }}
            >
              <Image source={{ uri: previewUri }} style={styles.photoPreview} resizeMode="contain" />

              {/* Feature 4: SVG Canvas for drawing annotation overlays */}
              <Svg style={StyleSheet.absoluteFillObject} pointerEvents={isAnnotating ? 'auto' : 'none'} {...(isAnnotating ? panResponder.panHandlers : {})}>
                {drawnPaths.map((stroke, idx) => (
                  <Polyline
                    key={`drawn_${idx}`}
                    points={stroke.map((p) => `${p.x},${p.y}`).join(' ')}
                    fill="none"
                    stroke="#FF3B30"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ))}
                {currentStroke.length > 1 && (
                  <Polyline
                    points={currentStroke.map((p: { x: number; y: number }) => `${p.x},${p.y}`).join(' ')}
                    fill="none"
                    stroke="#FF3B30"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
              </Svg>

              {/* Floating annotation toolbar */}
              <View style={styles.annotationFloatingBar}>
                <TouchableOpacity
                  style={[styles.annotationToolButton, isAnnotating && styles.annotationToolButtonActive]}
                  onPress={() => setIsAnnotating(!isAnnotating)}
                >
                  <Pencil size={15} color={isAnnotating ? '#0D0900' : modern.heading} />
                  <Text style={[styles.annotationToolText, isAnnotating && styles.annotationToolTextActive]}>
                    {isAnnotating ? 'Drawing: ON' : 'Draw circle'}
                  </Text>
                </TouchableOpacity>
                {drawnPaths.length > 0 && (
                  <TouchableOpacity style={styles.clearToolButton} onPress={clearAnnotations}>
                    <Trash2 size={15} color="#FFFFFF" />
                  </TouchableOpacity>
                )}
              </View>
            </View>
          ) : (
            <View style={styles.videoPreview}>
              <View style={styles.videoIcon}><Video size={58} color="#FFFFFF" /></View>
              <Text style={styles.videoDuration}>{Math.max(1, Math.round(metadata.durationMs / 1000))}s</Text>
            </View>
          )}

          {/* Feature 5: Severity self-rating selector */}
          {mode === 'single' && (
            <View style={styles.severitySection}>
              <Text style={styles.severityTitle}>Estimated severity</Text>
              <View style={styles.severityOptions}>
                <TouchableOpacity
                  style={[styles.severityButton, userSeverity === 1 && styles.severityButtonActive]}
                  onPress={() => setUserSeverity(1)}
                >
                  <Text style={styles.severityEmoji}>🟡</Text>
                  <Text style={[styles.severityText, userSeverity === 1 && styles.severityTextActive]}>Minor</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.severityButton, userSeverity === 2 && styles.severityButtonActive]}
                  onPress={() => setUserSeverity(2)}
                >
                  <Text style={styles.severityEmoji}>🟠</Text>
                  <Text style={[styles.severityText, userSeverity === 2 && styles.severityTextActive]}>Moderate</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.severityButton, userSeverity === 3 && styles.severityButtonActive]}
                  onPress={() => setUserSeverity(3)}
                >
                  <Text style={styles.severityEmoji}>🔴</Text>
                  <Text style={[styles.severityText, userSeverity === 3 && styles.severityTextActive]}>Severe</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          <View style={styles.metadataBar}>
            <View style={styles.metadataItem}><MapPin size={22} color={modern.primary} /><Text style={styles.metadataValue}>{metadata.locationTrack.length}</Text><Text style={styles.metadataLabel}>GPS</Text></View>
            <View style={styles.metadataDivider} />
            <View style={styles.metadataItem}>{mode === 'single' ? <Camera size={22} color={modern.primary} /> : <Route size={22} color={modern.primary} />}<Text style={styles.metadataValue}>{mode === 'single' ? '1' : Math.max(1, Math.round(metadata.durationMs / 1000))}</Text><Text style={styles.metadataLabel}>{mode === 'single' ? 'Photo' : 'Sec'}</Text></View>
          </View>
        </View>
      )}

      {captureState === 'complete' && (
        <View style={styles.complete}>
          <View
            style={[
              styles.completeIcon,
              uploadOutcome === 'duplicate' && styles.duplicateIcon,
              uploadOutcome === 'rejected' && styles.rejectedIcon,
              !wasUploaded && styles.pendingIcon,
            ]}
          >
            {!wasUploaded ? (
              <CloudOff size={48} color="#9A3412" />
            ) : uploadOutcome === 'duplicate' ? (
              <BookmarkCheck size={52} color="#2563EB" />
            ) : uploadOutcome === 'rejected' ? (
              <XCircle size={52} color="#DC2626" />
            ) : (
              <Check size={52} color="#166534" />
            )}
          </View>
          <Text style={styles.completeTitle}>
            {!wasUploaded
              ? 'Saved to send'
              : uploadOutcome === 'duplicate'
              ? 'Already detected'
              : uploadOutcome === 'rejected'
              ? 'Not detected'
              : uploadOutcome === 'verified'
              ? 'New pothole verified'
              : 'Report sent'}
          </Text>
          <Text style={styles.completeDetail}>{resultMessage}</Text>
          <TouchableOpacity style={styles.mapButton} onPress={navigation.popToTop}>
            <Check size={22} color="#FFFFFF" />
            <Text style={styles.mapButtonText}>Done</Text>
          </TouchableOpacity>
        </View>
      )}

      {(captureState === 'idle' || captureState === 'recording') && (
        <View style={styles.captureControls}>
          {captureState === 'recording' ? (
            <TouchableOpacity accessibilityLabel="Stop road recording" style={styles.stopButton} onPress={stopRoadRecording}><Square size={27} color="#FFFFFF" fill="#FFFFFF" /></TouchableOpacity>
          ) : (
            <TouchableOpacity
              accessibilityLabel={mode === 'single' ? 'Take photo' : 'Start road recording'}
              style={[styles.captureButton, !cameraReady && styles.disabledButton]}
              onPress={() => void (mode === 'single' ? capturePhoto() : startRoadRecording())}
              disabled={!cameraReady}
            >
              {mode === 'single' ? <Camera size={34} color="#FFFFFF" /> : <Video size={34} color="#FFFFFF" />}
            </TouchableOpacity>
          )}
        </View>
      )}

      {captureState === 'review' && (
        <View style={styles.reviewActions}>
          <TouchableOpacity style={styles.retakeButton} onPress={() => void retake()}><RotateCcw size={22} color={modern.textPrimary} /><Text style={styles.retakeText}>Again</Text></TouchableOpacity>
          <TouchableOpacity style={styles.uploadButton} onPress={() => void uploadEvidence()}><CloudUpload size={22} color="#FFFFFF" /><Text style={styles.uploadText}>Send</Text></TouchableOpacity>
        </View>
      )}

      {isBusy && (
        <View style={styles.busyOverlay}><ActivityIndicator size="large" color={modern.primary} /></View>
      )}

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, gap: 12, backgroundColor: modern.background },
  topBar: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12 },
  backButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radii.full, backgroundColor: modern.primary },
  heading: { flex: 1 },
  title: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.xl, color: modern.heading },
  modeLine: { marginTop: 2, flexDirection: 'row', alignItems: 'center', gap: 6 },
  modeText: { fontFamily: typography.fontFamilyMedium, fontSize: typography.sizes.xs, color: modern.textSecondary },
  cameraShell: { flex: 1, minHeight: 0, overflow: 'hidden', borderRadius: radii['2xl'], borderWidth: 1, borderColor: modern.border, backgroundColor: '#000000' },
  camera: { flex: 1 },
  permissionPanel: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  permissionText: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.lg, color: modern.textPrimary },
  recordingBadge: { position: 'absolute', top: 14, left: 14, minWidth: 78, height: 40, paddingHorizontal: 12, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.74)', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  recordingDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: modern.destructive },
  recordingTime: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.base, color: '#FFFFFF' },
  gpsBadge: { position: 'absolute', top: 14, right: 14, minWidth: 64, height: 40, paddingHorizontal: 10, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.74)', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  stillBadge: { backgroundColor: 'rgba(148,49,49,0.9)' },
  gpsCount: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.base, color: '#FFFFFF' },
  accuracyBadge: { position: 'absolute', top: 14, left: 14, height: 34, paddingHorizontal: 12, borderRadius: 17, flexDirection: 'row', alignItems: 'center', gap: 6, zIndex: 10 },
  accuracyHigh: { backgroundColor: 'rgba(22,163,74,0.85)' },
  accuracyGood: { backgroundColor: 'rgba(37,99,235,0.85)' },
  accuracyCalibrating: { backgroundColor: 'rgba(217,119,6,0.85)' },
  accuracyText: { fontFamily: typography.fontFamilyBold, fontSize: 11, color: '#FFFFFF' },
  captureControls: { height: 84, alignItems: 'center', justifyContent: 'center' },
  captureButton: { width: 74, height: 74, borderRadius: 37, alignItems: 'center', justifyContent: 'center', backgroundColor: modern.primary, borderWidth: 4, borderColor: '#4A4A4A' },
  stopButton: { width: 74, height: 74, borderRadius: 37, alignItems: 'center', justifyContent: 'center', backgroundColor: modern.destructive, borderWidth: 4, borderColor: '#7F1D1D' },
  disabledButton: { opacity: 0.45 },
  review: { flex: 1, gap: 10 },
  photoContainer: { flex: 1, minHeight: 0, borderRadius: radii['2xl'], overflow: 'hidden', backgroundColor: modern.surface },
  photoPreview: { width: '100%', height: '100%', borderRadius: radii['2xl'] },
  annotationFloatingBar: { position: 'absolute', top: 12, left: 12, right: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', zIndex: 10 },
  annotationToolButton: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 14, borderRadius: radii.full, backgroundColor: 'rgba(0,0,0,0.75)', borderWidth: 1, borderColor: modern.border },
  annotationToolButtonActive: { backgroundColor: modern.primary, borderColor: modern.primary },
  annotationToolText: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.xs, color: '#FFFFFF' },
  annotationToolTextActive: { color: '#FFFFFF' },
  clearToolButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(220,38,38,0.85)', alignItems: 'center', justifyContent: 'center' },
  severitySection: { padding: 12, borderRadius: radii.xl, backgroundColor: modern.surface, borderWidth: 1, borderColor: modern.border, gap: 6 },
  severityTitle: { fontFamily: typography.fontFamilyBold, fontSize: 11, color: modern.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5 },
  severityOptions: { flexDirection: 'row', gap: 8 },
  severityButton: { flex: 1, minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: radii.lg, borderWidth: 1, borderColor: modern.border, backgroundColor: modern.surfaceElevated },
  severityButtonActive: { borderColor: modern.primary, backgroundColor: modern.primary },
  severityEmoji: { fontSize: 14 },
  severityText: { fontFamily: typography.fontFamilyMedium, fontSize: typography.sizes.xs, color: modern.textSecondary },
  severityTextActive: { fontFamily: typography.fontFamilyBold, color: '#FFFFFF' },
  videoPreview: { flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center', gap: 18, borderRadius: radii['2xl'], backgroundColor: '#176B66' },
  videoIcon: { width: 116, height: 116, borderRadius: 58, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.2)' },
  videoDuration: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes['3xl'], color: '#FFFFFF' },
  metadataBar: { minHeight: 56, paddingHorizontal: 16, borderRadius: radii.xl, backgroundColor: modern.surface, borderWidth: 1, borderColor: modern.border, flexDirection: 'row', alignItems: 'center' },
  metadataItem: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  metadataValue: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.base, color: modern.heading },
  metadataLabel: { fontFamily: typography.fontFamilyMedium, fontSize: typography.sizes.xs, color: modern.textSecondary },
  metadataDivider: { width: 1, height: 28, backgroundColor: modern.border },
  reviewActions: { minHeight: 54, flexDirection: 'row', gap: 12 },
  retakeButton: { flex: 1, minHeight: 50, borderRadius: radii.full, borderWidth: 1, borderColor: modern.border, backgroundColor: modern.surface, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  retakeText: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.base, color: modern.textPrimary },
  uploadButton: { flex: 1.35, minHeight: 50, borderRadius: radii.full, backgroundColor: modern.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  uploadText: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.base, color: '#FFFFFF' },
  complete: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, paddingHorizontal: 20 },
  completeIcon: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: modern.cardGreen },
  duplicateIcon: { backgroundColor: modern.cardBlue },
  rejectedIcon: { backgroundColor: '#FEE2E2' },
  pendingIcon: { backgroundColor: modern.cardOrange },
  completeTitle: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes['2xl'], color: modern.heading },
  completeDetail: { fontFamily: typography.fontFamilyMedium, fontSize: typography.sizes.sm, color: modern.textSecondary, textAlign: 'center' },
  mapButton: { minWidth: 160, minHeight: 52, marginTop: 12, borderRadius: radii.full, backgroundColor: modern.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 24 },
  mapButtonText: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.base, color: '#FFFFFF' },
  busyOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.52)' },
});
