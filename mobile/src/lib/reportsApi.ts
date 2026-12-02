import { CitizenSession, saveCitizenSession } from './citizenSession';
import { refreshCitizenSession } from './citizenAuth';
import { listPendingEvidence } from './evidenceQueue';
import { EvidenceMetadata, EvidenceMode } from './evidenceTypes';

import { DEFAULT_API_URL } from '../constants/api';
export { DEFAULT_API_URL };
const apiUrl = (process.env.EXPO_PUBLIC_API_URL || DEFAULT_API_URL).replace(/\/$/, '');
export { getReportImageUrl, API_BASE_URL } from './imageMatcher';

export type CitizenReportStatus = 'waiting' | 'pending' | 'verified' | 'rejected' | 'fixed';

export interface DetectionDetails {
  isDetected: boolean;
  condition?: string;
  confidence?: number;
  severityScore?: number;
  potholeCount?: number;
  crackCount?: number;
  unpavedCount?: number;
  totalDefects?: number;
  statusLabel: string;
  descriptionText: string;
  badgeColorType: 'success' | 'destructive' | 'warning' | 'info' | 'secondary';
}

export interface CitizenReportItem {
  id: string;
  mode: EvidenceMode;
  status: CitizenReportStatus;
  createdAt: string;
  latitude: number;
  longitude: number;
  source: 'device' | 'server';
  aiResult?: any;
  detectionDetails: DetectionDetails;
  canonicalIssueId?: string | null;
  deduplicationState?: string | null;
  is_duplicate?: boolean;
  /** GPS + motion track stored by the mobile app at capture time (Feature 6: Road Track Replay) */
  evidenceMetadata?: EvidenceMetadata | null;
  image_s3_key?: string | null;
  mediaUri?: string | null;
}

interface ServerReport {
  id: string;
  image_s3_key?: string;
  report_type?: EvidenceMode;
  evidence_metadata?: any;
  canonical_issue_id?: string | null;
  deduplication_state?: string | null;
  is_duplicate?: boolean;
  ai_result?: any;
  status: CitizenReportStatus;
  created_at: string;
  latitude: number | string;
  longitude: number | string;
  address_notes?: string | null;
  block_id?: string | null;
  issue_condition?: string | null;
  issue_severity_score?: number | string | null;
  issue_pothole_count?: number | null;
  issue_confidence?: number | string | null;
  issue_evidence_count?: number | null;
}

function parseDetectionDetails(
  mode: EvidenceMode,
  status: CitizenReportStatus,
  aiResult: any,
  serverReport?: ServerReport,
  isAlreadyTagged?: boolean
): DetectionDetails {
  if (status === 'waiting') {
    return {
      isDetected: false,
      statusLabel: 'Waiting to send',
      descriptionText: 'Queued on phone · Tap to upload now',
      badgeColorType: 'secondary',
    };
  }

  if (status === 'pending') {
    return {
      isDetected: false,
      statusLabel: mode === 'road' ? 'Analyzing road video...' : 'Analyzing image...',
      descriptionText: 'AI model is inspecting the uploaded capture',
      badgeColorType: 'warning',
    };
  }

  if (status === 'fixed') {
    return {
      isDetected: true,
      statusLabel: mode === 'road' ? 'Road repaired' : 'Pothole fixed',
      descriptionText: 'Repair work has been recorded for this location',
      badgeColorType: 'info',
    };
  }

  // Parse AI result fields
  let parsedAi = aiResult;
  if (typeof parsedAi === 'string') {
    try {
      parsedAi = JSON.parse(parsedAi);
    } catch {
      parsedAi = null;
    }
  }

  // Fallback: check if server stored metadata/analysis JSON inside address_notes
  if (!parsedAi && serverReport?.address_notes && serverReport.address_notes.startsWith('{')) {
    try {
      parsedAi = JSON.parse(serverReport.address_notes);
    } catch {
      // ignore plain text notes
    }
  }

  const confidence = parsedAi?.confidence !== undefined
    ? Number(parsedAi.confidence)
    : serverReport?.issue_confidence !== null && serverReport?.issue_confidence !== undefined
    ? Number(serverReport.issue_confidence)
    : undefined;

  const severityScore = parsedAi?.severity_score !== undefined
    ? Number(parsedAi.severity_score)
    : parsedAi?.severityScore !== undefined
    ? Number(parsedAi.severityScore)
    : serverReport?.issue_severity_score !== null && serverReport?.issue_severity_score !== undefined
    ? Number(serverReport.issue_severity_score)
    : undefined;

  const potholeCount = parsedAi?.estimated_pothole_count ?? parsedAi?.details?.summary?.pothole_count ?? parsedAi?.potholeCount ?? serverReport?.issue_pothole_count ?? undefined;
  const crackCount = parsedAi?.details?.summary?.crack_count ?? undefined;
  const unpavedCount = parsedAi?.details?.summary?.unpaved_or_heavy_damage_count ?? undefined;

  const totalDefects = (potholeCount !== undefined || crackCount !== undefined || unpavedCount !== undefined)
    ? (Number(potholeCount || 0) + Number(crackCount || 0) + Number(unpavedCount || 0))
    : undefined;

  // Exact duplicate check:
  // const isDuplicate = report.deduplication_state === 'reused' OR report.is_duplicate
  // (Do NOT check canonical_issue_id or deduplication_state truthiness because "new" is truthy)
  const isDuplicate = isAlreadyTagged !== undefined
    ? Boolean(isAlreadyTagged)
    : (serverReport?.is_duplicate !== undefined
        ? Boolean(serverReport.is_duplicate)
        : serverReport?.deduplication_state === 'reused');

  if (mode === 'single') {
    if (status === 'verified') {
      const confStr = confidence ? ` (${Math.round(confidence * 100)}% confidence)` : '';
      if (isDuplicate) {
        return {
          isDetected: true,
          confidence,
          statusLabel: 'Already detected',
          descriptionText: `Pothole already on record · Tagged as duplicate verification`,
          badgeColorType: 'info',
        };
      }
      return {
        isDetected: true,
        confidence,
        statusLabel: 'New pothole verified',
        descriptionText: `Pothole detected by YOLOv12 model${confStr}`,
        badgeColorType: 'success',
      };
    } else {
      // rejected
      return {
        isDetected: false,
        statusLabel: 'Not detected',
        descriptionText: 'No pothole detected in uploaded photo',
        badgeColorType: 'destructive',
      };
    }
  } else {
    // Road coverage mode
    if (status === 'verified') {
      const defectParts: string[] = [];
      if (potholeCount && potholeCount > 0) defectParts.push(`${potholeCount} ${potholeCount === 1 ? 'pothole' : 'potholes'}`);
      if (crackCount && crackCount > 0) defectParts.push(`${crackCount} ${crackCount === 1 ? 'crack' : 'cracks'}`);
      if (unpavedCount && unpavedCount > 0) defectParts.push('unpaved section');

      let desc = defectParts.length > 0
        ? `${defectParts.join(', ')} detected`
        : 'Road damage detected by YOLOv12 model';

      if (severityScore !== undefined && severityScore > 0) {
        desc += ` · Severity: ${Math.round(severityScore)}/100`;
      } else if (confidence !== undefined && confidence > 0) {
        desc += ` · ${Math.round(confidence * 100)}% confidence`;
      }

      if (isDuplicate) {
        return {
          isDetected: true,
          confidence,
          severityScore,
          potholeCount,
          crackCount,
          unpavedCount,
          totalDefects,
          statusLabel: 'Already detected',
          descriptionText: `Road damage confirmed · Matched existing segment & recorded as supporting evidence`,
          badgeColorType: 'info',
        };
      }

      return {
        isDetected: true,
        confidence,
        severityScore,
        potholeCount,
        crackCount,
        unpavedCount,
        totalDefects,
        statusLabel: 'Road damage verified',
        descriptionText: desc,
        badgeColorType: 'success',
      };
    } else {
      // rejected road capture
      return {
        isDetected: false,
        statusLabel: 'No road damage detected',
        descriptionText: 'Clean road surface · No defects detected',
        badgeColorType: 'destructive',
      };
    }
  }
}

export async function getCitizenReports(session: CitizenSession): Promise<{
  reports: CitizenReportItem[];
  serverAvailable: boolean;
}> {
  const currentUserId = session?.user?.id;
  const pending = await listPendingEvidence(currentUserId);
  const deviceReports: CitizenReportItem[] = pending.map((item) => ({
    id: item.id,
    mode: item.mode,
    status: 'waiting',
    createdAt: item.createdAt,
    latitude: item.metadata.locationTrack[0].latitude,
    longitude: item.metadata.locationTrack[0].longitude,
    source: 'device',
    mediaUri: item.mediaUri,
    detectionDetails: parseDetectionDetails(item.mode, 'waiting', null),
  }));

  if (!apiUrl || !session.accessToken) {
    return { reports: deviceReports, serverAvailable: false };
  }

  try {
    let token = session.accessToken;
    let response = await fetch(`${apiUrl}/reports`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    // Seamless Token Refresh Handling:
    // If HTTP 401 Token Expired occurs, automatically refresh and retry without kicking the citizen out
    if (response.status === 401 && session.refreshToken) {
      try {
        const refreshed = await refreshCitizenSession(session.refreshToken);
        if (refreshed?.accessToken) {
          await saveCitizenSession(refreshed);
          token = refreshed.accessToken;
          response = await fetch(`${apiUrl}/reports`, {
            headers: { Authorization: `Bearer ${token}` },
          });
        }
      } catch {
        // Refresh failed, proceed to fallback error
      }
    }

    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || 'Could not load reports.');
    const rawReports = ((body.reports || []) as ServerReport[]);

    const serverReports = rawReports.map((report) => {
      const mode: EvidenceMode = report.report_type === 'road' ? 'road' : 'single';
      const repLat = Number(report.latitude);
      const repLon = Number(report.longitude);

      // Explicit duplicate contract from server:
      // const isDuplicate = report.deduplication_state === 'reused' OR report.is_duplicate
      const isDuplicate = report.is_duplicate !== undefined
        ? Boolean(report.is_duplicate)
        : report.deduplication_state === 'reused';

      // Parse evidence_metadata JSONB so Road Track Replay can access locationTrack
      let evidenceMetadata: EvidenceMetadata | null = null;
      if (report.evidence_metadata) {
        try {
          evidenceMetadata = typeof report.evidence_metadata === 'string'
            ? JSON.parse(report.evidence_metadata)
            : report.evidence_metadata;
        } catch {
          evidenceMetadata = null;
        }
      }
      return {
        id: report.id,
        mode,
        status: report.status,
        createdAt: report.created_at,
        latitude: repLat,
        longitude: repLon,
        source: 'server' as const,
        aiResult: report.ai_result,
        canonicalIssueId: report.canonical_issue_id,
        deduplicationState: report.deduplication_state || null,
        is_duplicate: isDuplicate,
        evidenceMetadata,
        image_s3_key: report.image_s3_key || null,
        detectionDetails: parseDetectionDetails(mode, report.status, report.ai_result, report, isDuplicate),
      };
    });
    return {
      reports: [...deviceReports, ...serverReports].sort(
        (first, second) => Date.parse(second.createdAt) - Date.parse(first.createdAt)
      ),
      serverAvailable: true,
    };
  } catch {
    return { reports: deviceReports, serverAvailable: false };
  }
}
