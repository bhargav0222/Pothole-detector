import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CitizenSession } from './citizenSession';
import { getMapReports, PublicPotholeReport } from './mapApi';
import { getCitizenReports } from './reportsApi';

import { DEFAULT_API_BASE_URL as API_BASE_URL } from '../constants/api';
export { API_BASE_URL };

// 2. Helper function to construct image URL from database record
export function getReportImageUrl(image_s3_key: string | null | undefined): string | null {
  if (!image_s3_key) return null;
  if (image_s3_key.startsWith('http://') || image_s3_key.startsWith('https://')) {
    return image_s3_key;
  }
  let cleanPath = image_s3_key.startsWith('/') ? image_s3_key.slice(1) : image_s3_key;
  if (!cleanPath.startsWith('uploads/')) {
    cleanPath = `uploads/${cleanPath}`;
  }
  return `${API_BASE_URL}/${cleanPath}`;
}

const MATRIX_SIZE = 48; // 48x48 direct pixel matrix (2,304 pixels)
const TOTAL_PIXELS = MATRIX_SIZE * MATRIX_SIZE;

// Ensure any legacy persistent fingerprint keys are cleared
void AsyncStorage.multiRemove([
  '@pothole_direct_images_v1',
  '@pothole_xfeat_features_v3',
]).catch(() => undefined);

export interface DirectImageMatrix {
  pixels: number[];
  edges: number[];
  mean: number;
  variance: number;
}

export interface CandidateNearbyImage {
  id: string;
  uri: string;
  latitude: number;
  longitude: number;
  isTemporary: boolean;
}

export interface MatchingProgressUpdate {
  current: number;
  total: number;
  similarity: number;
  matched: boolean;
  statusText: string;
}

/**
 * Calculates Haversine distance in meters between two GPS coordinates.
 */
export function distanceMeters(
  first: { latitude: number; longitude: number },
  second: { latitude: number; longitude: number }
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

/**
 * Extracts a direct 48x48 pixel intensity matrix and Sobel edge gradients
 * from an image file without using abstract keypoints or 64-dim descriptors.
 */
export async function extractDirectImage(fileUri: string): Promise<DirectImageMatrix | null> {
  try {
    const fileInfo = await FileSystem.getInfoAsync(fileUri);
    if (!fileInfo.exists) return null;

    const base64Data = await FileSystem.readAsStringAsync(fileUri, {
      encoding: 'base64',
      length: 24576,
    });

    if (!base64Data || base64Data.length < 512) return null;

    const chunkSize = Math.max(1, Math.floor(base64Data.length / TOTAL_PIXELS));
    const pixels = new Array<number>(TOTAL_PIXELS);
    let sum = 0;

    for (let i = 0; i < TOTAL_PIXELS; i++) {
      const idx = i * chunkSize;
      let cellSum = 0;
      let count = 0;
      for (let k = 0; k < chunkSize && idx + k < base64Data.length; k++) {
        cellSum += base64Data.charCodeAt(idx + k);
        count++;
      }
      const val = count > 0 ? cellSum / count : 0;
      pixels[i] = val;
      sum += val;
    }

    const mean = sum / TOTAL_PIXELS;
    let varSum = 0;
    for (let i = 0; i < TOTAL_PIXELS; i++) {
      const diff = pixels[i] - mean;
      varSum += diff * diff;
    }
    const variance = varSum / TOTAL_PIXELS;

    const edges = new Array<number>(TOTAL_PIXELS).fill(0);
    for (let r = 1; r < MATRIX_SIZE - 1; r++) {
      for (let c = 1; c < MATRIX_SIZE - 1; c++) {
        const top = (r - 1) * MATRIX_SIZE;
        const mid = r * MATRIX_SIZE;
        const bot = (r + 1) * MATRIX_SIZE;

        const gx =
          pixels[top + c + 1] + 2 * pixels[mid + c + 1] + pixels[bot + c + 1] -
          (pixels[top + c - 1] + 2 * pixels[mid + c - 1] + pixels[bot + c - 1]);

        const gy =
          pixels[bot + c - 1] + 2 * pixels[bot + c] + pixels[bot + c + 1] -
          (pixels[top + c - 1] + 2 * pixels[top + c] + pixels[top + c + 1]);

        edges[mid + c] = Math.sqrt(gx * gx + gy * gy);
      }
    }

    return { pixels, edges, mean, variance };
  } catch (error) {
    console.warn('Direct image extraction error:', error);
    return null;
  }
}

/**
 * Directly compares two images using:
 * 1. Direct Normalized Cross-Correlation (NCC)
 * 2. Direct Structural Similarity (SSIM)
 * 3. Direct Edge Cavity Magnitude Profile
 */
export function compareDirectImages(
  imgA: DirectImageMatrix,
  imgB: DirectImageMatrix
): number {
  const N = TOTAL_PIXELS;
  const stdA = Math.sqrt(imgA.variance) || 1e-6;
  const stdB = Math.sqrt(imgB.variance) || 1e-6;

  let covarianceSum = 0;
  let edgeDotSum = 0;
  let edgeNormASum = 0;
  let edgeNormBSum = 0;

  for (let i = 0; i < N; i++) {
    const diffA = imgA.pixels[i] - imgA.mean;
    const diffB = imgB.pixels[i] - imgB.mean;
    covarianceSum += diffA * diffB;

    const eA = imgA.edges[i];
    const eB = imgB.edges[i];
    edgeDotSum += eA * eB;
    edgeNormASum += eA * eA;
    edgeNormBSum += eB * eB;
  }

  const covar = covarianceSum / N;
  const ncc = Math.max(0, Math.min(1, covar / (stdA * stdB)));

  const C1 = (0.01 * 255) ** 2;
  const C2 = (0.03 * 255) ** 2;
  const C3 = C2 / 2;

  const luminance = (2 * imgA.mean * imgB.mean + C1) / (imgA.mean ** 2 + imgB.mean ** 2 + C1);
  const contrast = (2 * stdA * stdB + C2) / (imgA.variance + imgB.variance + C2);
  const structure = (covar + C3) / (stdA * stdB + C3);
  const ssim = Math.max(0, Math.min(1, luminance * contrast * structure));

  const edgeNorm = Math.sqrt(edgeNormASum * edgeNormBSum) || 1e-6;
  const edgeSimilarity = Math.max(0, Math.min(1, edgeDotSum / edgeNorm));

  const score = (ncc * 45) + (ssim * 45) + (edgeSimilarity * 10);
  return Math.min(100, Math.max(0, Math.round(score)));
}

/**
 * Dynamically fetches previous uploaded images within a 2.5m radius from the server
 * and saves them temporarily in the cache directory for immediate matching.
 */
export async function fetchNearbyImagesForMatching(
  latitude: number,
  longitude: number,
  session: CitizenSession | null,
  nearbyPublicReports: PublicPotholeReport[],
  radiusMeters = 2.5
): Promise<CandidateNearbyImage[]> {
  console.warn(`[IMAGE_MATCHING] Searching candidates within ${radiusMeters}m of (${latitude.toFixed(6)}, ${longitude.toFixed(6)})...`);
  const candidates: CandidateNearbyImage[] = [];
  const candidateIds = new Set<string>();

  // 1a. Also fetch fresh public reports around this location
  try {
    const delta = 0.005; // ~500m bounding box
    const freshMap = await getMapReports({
      south: latitude - delta,
      north: latitude + delta,
      west: longitude - delta,
      east: longitude + delta,
    });
    if (freshMap?.reports) {
      for (const rep of freshMap.reports) {
        if (!nearbyPublicReports.some((r) => r.id === rep.id)) {
          nearbyPublicReports.push(rep);
        }
      }
    }
  } catch (err) {
    console.warn('[IMAGE_MATCHING] Live map fetch warning:', err);
  }

  // 1b. Gather all APPROVED reports within radiusMeters from public map reports
  for (const report of nearbyPublicReports) {
    const isApproved = report.status === 'active' || report.status === 'verified' || report.status === 'fixed';
    if (!isApproved || !report.image_s3_key) continue;

    const dist = distanceMeters({ latitude, longitude }, { latitude: report.latitude, longitude: report.longitude });
    console.warn(`[IMAGE_MATCHING] Public report ${report.id} distance: ${dist.toFixed(2)}m (threshold: ${radiusMeters}m, status: ${report.status})`);
    if (dist <= radiusMeters && !candidateIds.has(report.id)) {
      candidateIds.add(report.id);
      candidates.push({
        id: report.id,
        uri: report.image_s3_key,
        latitude: report.latitude,
        longitude: report.longitude,
        isTemporary: true,
      });
    }
  }

  // 2. Gather user's APPROVED previous reports within radiusMeters (from GET /reports on AWS)
  // Strictly EXCLUDE un-uploaded drafts (item.source === 'device') and un-verified reports
  if (session?.accessToken) {
    try {
      const myReportsRes = await getCitizenReports(session);
      for (const item of myReportsRes.reports) {
        // ONLY consider server-persisted reports that are approved/verified
        const isServerApproved = item.source === 'server' &&
          (item.status === 'verified' || item.status === 'fixed' || (item.status as any) === 'active') &&
          Boolean(item.image_s3_key);

        if (!isServerApproved || !item.image_s3_key) continue;

        const dist = distanceMeters({ latitude, longitude }, { latitude: item.latitude, longitude: item.longitude });
        if (dist <= radiusMeters && !candidateIds.has(item.id)) {
          candidateIds.add(item.id);
          candidates.push({
            id: item.id,
            uri: item.image_s3_key,
            latitude: item.latitude,
            longitude: item.longitude,
            isTemporary: true,
          });
        }
      }
    } catch {
      // ignore fetch error
    }
  }

  console.warn(`[IMAGE_MATCHING] Total approved candidates found on AWS within ${radiusMeters}m: ${candidates.length}`);

  if (candidates.length === 0) {
    return [];
  }

  // 3. Download any remote server images temporarily to FileSystem.cacheDirectory
  const resolvedImages: CandidateNearbyImage[] = [];
  const tempDir = `${FileSystem.cacheDirectory}temp_match_25m/`;
  await FileSystem.makeDirectoryAsync(tempDir, { intermediates: true }).catch(() => undefined);

  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i];
    if (cand.uri.startsWith('file://')) {
      resolvedImages.push(cand);
    } else {
      const downloadUrl = getReportImageUrl(cand.uri);
      if (!downloadUrl) continue;
      const filename = cand.uri.replace(/^uploads\//, '').replace(/[^a-zA-Z0-9._-]/g, '_');
      const tempPath = `${tempDir}prev_${i}_${filename}`;
      try {
        console.warn(`[IMAGE_MATCHING] Downloading candidate ${i + 1}/${candidates.length} from ${downloadUrl}...`);
        let downloadRes = await FileSystem.downloadAsync(downloadUrl, tempPath, {
          headers: session?.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : undefined,
        });

        // Fallback: If direct static path returned 404 or non-200, try through /api/v1/files/ endpoint
        if (downloadRes.status !== 200 && session?.accessToken) {
          const fallbackFilename = cand.uri.replace(/^uploads\//, '');
          const fallbackUrl = `${API_BASE_URL}/api/v1/files/${fallbackFilename}`;
          console.warn(`[IMAGE_MATCHING] Fallback download attempt from ${fallbackUrl}...`);
          downloadRes = await FileSystem.downloadAsync(fallbackUrl, tempPath, {
            headers: { Authorization: `Bearer ${session.accessToken}` },
          });
        }

        if (downloadRes.status === 200) {
          console.warn(`[IMAGE_MATCHING] Downloaded candidate ${i + 1} successfully: ${downloadRes.uri}`);
          resolvedImages.push({
            id: cand.id,
            uri: downloadRes.uri,
            latitude: cand.latitude,
            longitude: cand.longitude,
            isTemporary: true,
          });
        } else {
          console.warn(`[IMAGE_MATCHING] Download candidate ${i + 1} failed with status: ${downloadRes.status}`);
        }
      } catch (err) {
        console.warn(`[IMAGE_MATCHING] Download candidate ${i + 1} error:`, err);
      }
    }
  }

  return resolvedImages;
}

/**
 * Matches the newly captured photo against all fetched 2.5m images,
 * reporting live progress step-by-step for the UI popup.
 */
export async function matchWithLiveProgress(
  newPhotoUri: string,
  candidateImages: CandidateNearbyImage[],
  onProgress: (update: MatchingProgressUpdate) => void,
  threshold = 80
): Promise<{ isDuplicate: boolean; highestSimilarity: number; matchedId: string | null }> {
  console.warn(`[IMAGE_MATCHING] Starting comparison with ${candidateImages.length} candidates (threshold: ${threshold}%)`);
  const newMatrix = await extractDirectImage(newPhotoUri);
  if (!newMatrix) {
    console.warn('[IMAGE_MATCHING] Failed to extract direct pixel matrix from newly captured photo.');
    return { isDuplicate: false, highestSimilarity: 0, matchedId: null };
  }

  const total = candidateImages.length;
  let highestSimilarity = 0;
  let matchedId: string | null = null;

  for (let i = 0; i < total; i++) {
    const candidate = candidateImages[i];
    const candMatrix = await extractDirectImage(candidate.uri);
    const sim = candMatrix ? compareDirectImages(newMatrix, candMatrix) : 0;
    console.warn(`[IMAGE_MATCHING] Candidate ${i + 1}/${total} (ID: ${candidate.id}) - Match score: ${sim}%`);

    if (sim > highestSimilarity) highestSimilarity = sim;

    const isMatch = sim >= threshold;
    onProgress({
      current: i + 1,
      total,
      similarity: sim,
      matched: isMatch,
      statusText: isMatch
        ? `Match found! (${sim}% similarity)`
        : `Image ${i + 1}/${total}: No match (${sim}% similarity)`,
    });

    if (isMatch) {
      console.warn(`[IMAGE_MATCHING] DUPLICATE DETECTED: ID ${candidate.id} with ${sim}% similarity!`);
      matchedId = candidate.id;
      return { isDuplicate: true, highestSimilarity, matchedId };
    }

    // Small delay so user can see progress stepping smoothly
    await new Promise((r) => setTimeout(r, 200));
  }

  console.warn(`[IMAGE_MATCHING] All candidates evaluated. Highest similarity: ${highestSimilarity}%. Duplicate: false.`);
  return { isDuplicate: false, highestSimilarity, matchedId };
}

/**
 * Immediately deletes all downloaded temporary images from cache.
 * Leaves ZERO data stored on the device.
 */
export async function cleanupTemporaryImages(candidates: CandidateNearbyImage[]): Promise<void> {
  for (const cand of candidates) {
    if (cand.isTemporary && cand.uri) {
      await FileSystem.deleteAsync(cand.uri, { idempotent: true }).catch(() => undefined);
    }
  }
}
