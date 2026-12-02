import { PublicPotholeReport } from './mapApi';

export const SANDBOX_RADIUS_METERS = 2.5;
export const MARKED_ZONE_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface SandboxCoordinate {
  latitude: number;
  longitude: number;
}

export function distanceMeters(
  first: SandboxCoordinate,
  second: SandboxCoordinate
): number {
  const earthRadius = 6_371_000;
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitudeDelta = toRadians(second.latitude - first.latitude);
  const longitudeDelta = toRadians(second.longitude - first.longitude);
  const firstLatitude = toRadians(first.latitude);
  const secondLatitude = toRadians(second.latitude);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(firstLatitude) * Math.cos(secondLatitude) * Math.sin(longitudeDelta / 2) ** 2;
  return 2 * earthRadius * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

export type SandboxCheckResult =
  | {
      allowed: true;
      requiresImageMatch: false;
      reason: 'fresh_location';
      nearestDistanceMeters?: number;
    }
  | {
      allowed: true;
      requiresImageMatch: true;
      reason: 'nearby_active_report';
      existingReport: PublicPotholeReport;
      nearestDistanceMeters: number;
    }
  | {
      allowed: false;
      reason: 'marked_for_repair';
      message: string;
      existingReport: PublicPotholeReport;
      nearestDistanceMeters: number;
    };

/**
 * Checks a location against known nearby reports within 2.5 meters.
 */
export function evaluateLocationSandbox(
  currentLocation: SandboxCoordinate,
  nearbyReports: PublicPotholeReport[],
  radiusMeters = SANDBOX_RADIUS_METERS
): SandboxCheckResult {
  let nearestReport: PublicPotholeReport | null = null;
  let minDistance = Infinity;

  for (const report of nearbyReports) {
    const dist = distanceMeters(currentLocation, {
      latitude: report.latitude,
      longitude: report.longitude,
    });

    if (dist < minDistance) {
      minDistance = dist;
      nearestReport = report;
    }
  }

  // 1. Fresh location (> 2.5m away from any existing report)
  if (!nearestReport || minDistance > radiusMeters) {
    return {
      allowed: true,
      requiresImageMatch: false,
      reason: 'fresh_location',
      nearestDistanceMeters: minDistance < Infinity ? minDistance : undefined,
    };
  }

  // 2. Location has an existing report within 2.5 meters
  const reportTime = Date.parse(nearestReport.created_at || '');
  const isOlderThanWeek = !Number.isNaN(reportTime) && Date.now() - reportTime >= MARKED_ZONE_AGE_MS;
  const isVerifiedOrFixed = nearestReport.status === 'verified' || nearestReport.status === 'fixed';

  // If verified and >= 7 days old, prompt that the location is already marked and queued
  if (isVerifiedOrFixed && isOlderThanWeek) {
    return {
      allowed: false,
      reason: 'marked_for_repair',
      message: 'This road location is already marked on the road authority map and queued for repair.',
      existingReport: nearestReport,
      nearestDistanceMeters: minDistance,
    };
  }

  // 3. Location is within 2.5m and recent: Requires on-device image matching
  return {
    allowed: true,
    requiresImageMatch: true,
    reason: 'nearby_active_report',
    existingReport: nearestReport,
    nearestDistanceMeters: minDistance,
  };
}
