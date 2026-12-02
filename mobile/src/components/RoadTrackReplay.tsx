import React, { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Svg, { Circle, Polyline } from "react-native-svg";
import { Pause, Play } from "lucide-react-native";
import { dark, radii, typography } from "../constants/theme";
import { EvidenceLocationSample } from "../lib/evidenceTypes";

interface RoadTrackReplayProps {
  locationTrack: EvidenceLocationSample[];
}

const SVG_WIDTH = 300;
const SVG_HEIGHT = 160;
const PADDING = 18;

function normaliseTrack(track: EvidenceLocationSample[]): { points: { x: number; y: number }[]; polylineStr: string } {
  if (track.length < 2) {
    const x = SVG_WIDTH / 2; const y = SVG_HEIGHT / 2;
    return { points: [{ x, y }], polylineStr: `${x},${y}` };
  }
  const lats = track.map((t) => t.latitude);
  const lngs = track.map((t) => t.longitude);
  const minLat = Math.min(...lats); const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs); const maxLng = Math.max(...lngs);
  const latRange = maxLat - minLat || 0.0001;
  const lngRange = maxLng - minLng || 0.0001;
  const drawW = SVG_WIDTH - PADDING * 2;
  const drawH = SVG_HEIGHT - PADDING * 2;
  const points = track.map((t) => ({
    x: PADDING + ((t.longitude - minLng) / lngRange) * drawW,
    y: PADDING + (1 - (t.latitude - minLat) / latRange) * drawH,
  }));
  const polylineStr = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  return { points, polylineStr };
}

export function RoadTrackReplay({ locationTrack }: RoadTrackReplayProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const animRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const { points, polylineStr } = React.useMemo(() => normaliseTrack(locationTrack), [locationTrack]);

  const stopAnimation = useCallback(() => {
    if (animRef.current) { clearInterval(animRef.current); animRef.current = null; }
  }, []);

  const startAnimation = useCallback(() => {
    if (locationTrack.length < 2) return;
    stopAnimation();
    let idx = currentIndex >= locationTrack.length - 1 ? 0 : currentIndex;
    setCurrentIndex(idx); setIsPlaying(true);
    animRef.current = setInterval(() => {
      idx++;
      setCurrentIndex(idx);
      if (idx >= locationTrack.length - 1) { stopAnimation(); setIsPlaying(false); }
    }, 120);
  }, [currentIndex, locationTrack.length, stopAnimation]);

  const togglePlayPause = () => { if (isPlaying) { stopAnimation(); setIsPlaying(false); } else { startAnimation(); } };
  useEffect(() => () => stopAnimation(), [stopAnimation]);

  const dotPoint = points[Math.min(currentIndex, points.length - 1)];
  const sample = locationTrack[Math.min(currentIndex, locationTrack.length - 1)];
  const speedKmh = sample?.speed != null && sample.speed >= 0 ? (sample.speed * 3.6).toFixed(1) : null;
  const elapsedSec = sample ? Math.round(sample.elapsedMs / 1000) : 0;

  return (
    <View style={styles.container}>
      <View style={styles.mapWrap}>
        <Svg width={SVG_WIDTH} height={SVG_HEIGHT}>
          <Polyline points={polylineStr} fill="none" stroke={dark.success} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          {points.length > 0 && <Circle cx={points[0].x} cy={points[0].y} r={5} fill={dark.primary} opacity={0.8} />}
          {dotPoint && (<>
            <Circle cx={dotPoint.x} cy={dotPoint.y} r={9} fill={dark.primary} opacity={0.25} />
            <Circle cx={dotPoint.x} cy={dotPoint.y} r={5.5} fill={dark.primary} />
          </>)}
        </Svg>
      </View>
      <View style={styles.controls}>
        <TouchableOpacity style={styles.playButton} onPress={togglePlayPause} disabled={locationTrack.length < 2}>
          {isPlaying ? <Pause size={18} color="#FFFFFF" fill="#FFFFFF" /> : <Play size={18} color="#FFFFFF" fill="#FFFFFF" />}
          <Text style={styles.playLabel}>{isPlaying ? "Pause" : "Replay track"}</Text>
        </TouchableOpacity>
        <View style={styles.telemetry}><Text style={styles.telemetryValue}>{elapsedSec}s</Text><Text style={styles.telemetryLabel}>Elapsed</Text></View>
        {speedKmh !== null && <View style={styles.telemetry}><Text style={styles.telemetryValue}>{speedKmh}</Text><Text style={styles.telemetryLabel}>km/h</Text></View>}
        <View style={styles.telemetry}><Text style={styles.telemetryValue}>{locationTrack.length}</Text><Text style={styles.telemetryLabel}>GPS pts</Text></View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  mapWrap: { width: SVG_WIDTH, height: SVG_HEIGHT, borderRadius: radii.md, overflow: "hidden", backgroundColor: "#0A0600", borderWidth: 1, borderColor: dark.border, alignSelf: "center" },
  controls: { flexDirection: "row", alignItems: "center", gap: 10 },
  playButton: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radii.md, backgroundColor: dark.success },
  playLabel: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.xs, color: "#FFFFFF" },
  telemetry: { alignItems: "center", gap: 2 },
  telemetryValue: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.sm, color: dark.heading },
  telemetryLabel: { fontFamily: typography.fontFamilyMedium, fontSize: 10, color: dark.textSecondary },
});
