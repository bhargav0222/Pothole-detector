import NetInfo from '@react-native-community/netinfo';
import * as FileSystem from 'expo-file-system/legacy';
import { CitizenSession, saveCitizenSession } from './citizenSession';
import { refreshCitizenSession } from './citizenAuth';
import { listPendingEvidence, removePendingEvidence } from './evidenceQueue';
import { PendingEvidence } from './evidenceTypes';

import { DEFAULT_API_URL } from '../constants/api';
export { DEFAULT_API_URL };
const apiUrl = (process.env.EXPO_PUBLIC_API_URL || DEFAULT_API_URL).replace(/\/$/, '');

export type EvidenceUploadResult =
  | {
      sent: true;
      evidenceId: string;
      reportId?: string;
      status?: string;
      analysisState?: string;
      deduplicationState?: string;
      is_duplicate?: boolean;
      canonicalIssueId?: string | null;
    }
  | { sent: false; reason: string };

export async function uploadPendingEvidence(
  item: PendingEvidence,
  session: CitizenSession
): Promise<EvidenceUploadResult> {
  const network = await NetInfo.fetch();
  if (network.isConnected === false) {
    console.warn('[EVIDENCE_UPLOAD] Network is disconnected.');
    return { sent: false, reason: 'Waiting for network connection' };
  }
  if (!apiUrl) {
    console.warn('[EVIDENCE_UPLOAD] API URL is not set.');
    return { sent: false, reason: 'Waiting for server' };
  }
  if (!session.accessToken) {
    console.warn('[EVIDENCE_UPLOAD] Session has no access token.');
    return { sent: false, reason: 'Sign in again to upload' };
  }

  // Account boundary safety: never upload another account's offline evidence
  if (item.userId && session.user?.id && item.userId !== session.user.id) {
    console.warn(`[EVIDENCE_UPLOAD] Mismatched account for item ${item.id}. Item user: ${item.userId}, current session: ${session.user.id}`);
    return { sent: false, reason: 'Evidence belongs to a different user account' };
  }

  const uploadEndpoint = `${apiUrl}/uploads/evidence`;
  console.warn(`[EVIDENCE_UPLOAD] Starting upload of ${item.id} (${item.mediaType}) to ${uploadEndpoint}`);

  // 1. Try FileSystem.uploadAsync (Native background/streaming multipart upload, bypasses JS FormData hanging)
  try {
    let uploadRes = await FileSystem.uploadAsync(uploadEndpoint, item.mediaUri, {
      httpMethod: 'POST',
      uploadType: FileSystem.FileSystemUploadType.MULTIPART,
      fieldName: 'media',
      mimeType: item.mediaType,
      parameters: {
        metadata: JSON.stringify(item.metadata),
      },
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
      },
    });

    // Seamless Token Refresh Handling:
    // If upload fails with HTTP 401, refresh token and retry upload once
    if (uploadRes.status === 401 && session.refreshToken) {
      try {
        const refreshed = await refreshCitizenSession(session.refreshToken);
        if (refreshed?.accessToken) {
          await saveCitizenSession(refreshed);
          uploadRes = await FileSystem.uploadAsync(uploadEndpoint, item.mediaUri, {
            httpMethod: 'POST',
            uploadType: FileSystem.FileSystemUploadType.MULTIPART,
            fieldName: 'media',
            mimeType: item.mediaType,
            parameters: {
              metadata: JSON.stringify(item.metadata),
            },
            headers: {
              Authorization: `Bearer ${refreshed.accessToken}`,
            },
          });
        }
      } catch {
        // Refresh retry failed, proceed to error logging
      }
    }

    console.warn(`[EVIDENCE_UPLOAD] Native FileSystem upload response status: ${uploadRes.status}`);
    if (uploadRes.status >= 200 && uploadRes.status < 300) {
      let body: any = {};
      try {
        body = JSON.parse(uploadRes.body);
      } catch {
        // ignore json parse error
      }
      await removePendingEvidence(item.id);
      // Auto-cleanup local cached media file after successful upload (Feature 6)
      if (item.mediaUri && item.mediaUri.startsWith('file://')) {
        void FileSystem.deleteAsync(item.mediaUri, { idempotent: true }).catch(() => undefined);
      }
      console.warn(`[EVIDENCE_UPLOAD] Upload SUCCESS for ${item.id}`);
      return {
        sent: true,
        evidenceId: body.evidence_id || body.id || item.id,
        reportId: body.report_id,
        status: body.status,
        analysisState: body.analysis_state,
        deduplicationState: body.deduplication_state,
        is_duplicate: body.is_duplicate !== undefined ? Boolean(body.is_duplicate) : body.deduplication_state === 'reused',
        canonicalIssueId: body.canonical_issue_id,
      };
    } else {
      let errorMsg = 'Upload failed';
      try {
        const body = JSON.parse(uploadRes.body);
        if (body.error) errorMsg = body.error;
      } catch {
        errorMsg = `Server returned HTTP ${uploadRes.status}`;
      }
      console.warn(`[EVIDENCE_UPLOAD] Native upload rejected by server: ${errorMsg}`);
      return { sent: false, reason: errorMsg };
    }
  } catch (nativeErr) {
    console.warn('[EVIDENCE_UPLOAD] Native upload network error, attempting FormData fallback:', nativeErr);
  }

  // 2. Fallback to standard fetch with FormData
  try {
    const body = new FormData();
    body.append('media', {
      uri: item.mediaUri,
      name: item.mediaName,
      type: item.mediaType,
    } as any);
    body.append('metadata', JSON.stringify(item.metadata));

    let response = await fetch(uploadEndpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.accessToken}` },
      body,
    });
    if (response.status === 401 && session.refreshToken) {
      try {
        const refreshed = await refreshCitizenSession(session.refreshToken);
        if (refreshed?.accessToken) {
          await saveCitizenSession(refreshed);
          response = await fetch(uploadEndpoint, {
            method: 'POST',
            headers: { Authorization: `Bearer ${refreshed.accessToken}` },
            body,
          });
        }
      } catch {
        // ignore refresh retry failure
      }
    }
    const responseBody = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.warn('[EVIDENCE_UPLOAD] Fallback upload rejected:', responseBody.error);
      return { sent: false, reason: responseBody.error || 'Upload failed' };
    }
    await removePendingEvidence(item.id);
    // Auto-cleanup local cached media file after successful upload (Feature 6)
    if (item.mediaUri && item.mediaUri.startsWith('file://')) {
      void FileSystem.deleteAsync(item.mediaUri, { idempotent: true }).catch(() => undefined);
    }
    console.warn(`[EVIDENCE_UPLOAD] Fallback upload SUCCESS for ${item.id}`);
    return {
      sent: true,
      evidenceId: responseBody.evidence_id || responseBody.id || item.id,
      reportId: responseBody.report_id,
      status: responseBody.status,
      analysisState: responseBody.analysis_state,
      deduplicationState: responseBody.deduplication_state,
      is_duplicate: responseBody.is_duplicate !== undefined ? Boolean(responseBody.is_duplicate) : responseBody.deduplication_state === 'reused',
      canonicalIssueId: responseBody.canonical_issue_id,
    };
  } catch (fallbackErr) {
    console.warn('[EVIDENCE_UPLOAD] Fallback upload network error:', fallbackErr);
    return { sent: false, reason: 'Upload network error' };
  }
}

export async function flushPendingEvidence(session: CitizenSession) {
  const currentUserId = session?.user?.id;
  const queue = await listPendingEvidence(currentUserId);
  const results: EvidenceUploadResult[] = [];
  for (const item of queue) {
    const result = await uploadPendingEvidence(item, session);
    results.push(result);
    if (!result.sent) break;
  }
  return results;
}

/**
 * Feature 1: Setup silent auto-flusher whenever device reconnects to internet
 */
let netInfoUnsubscribe: (() => void) | null = null;
export function startNetworkAutoFlusher(getSession: () => CitizenSession | null): () => void {
  if (netInfoUnsubscribe) {
    netInfoUnsubscribe();
  }
  let isFlushing = false;
  netInfoUnsubscribe = NetInfo.addEventListener((state) => {
    if (state.isConnected && state.isInternetReachable !== false) {
      const session = getSession();
      if (session?.accessToken && !isFlushing) {
        isFlushing = true;
        flushPendingEvidence(session)
          .catch(() => undefined)
          .finally(() => {
            isFlushing = false;
          });
      }
    }
  });
  return () => {
    if (netInfoUnsubscribe) {
      netInfoUnsubscribe();
      netInfoUnsubscribe = null;
    }
  };
}
