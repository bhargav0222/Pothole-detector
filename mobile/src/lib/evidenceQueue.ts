import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { EvidenceMetadata, PendingEvidence } from './evidenceTypes';

const QUEUE_KEY = '@pothole-reporter/pending-evidence-v1';
const EVIDENCE_DIRECTORY = `${FileSystem.documentDirectory}pending-evidence/`;

let queueMutation: Promise<void> = Promise.resolve();

async function readQueueUnsafe(): Promise<PendingEvidence[]> {
  const stored = await AsyncStorage.getItem(QUEUE_KEY);
  if (!stored) return [];
  try {
    return JSON.parse(stored) as PendingEvidence[];
  } catch {
    await AsyncStorage.removeItem(QUEUE_KEY);
    return [];
  }
}

function mutateQueue<T>(operation: () => Promise<T>): Promise<T> {
  const result = queueMutation.then(operation, operation);
  queueMutation = result.then(() => undefined, () => undefined);
  return result;
}

async function ensureEvidenceDirectory() {
  const info = await FileSystem.getInfoAsync(EVIDENCE_DIRECTORY);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(EVIDENCE_DIRECTORY, { intermediates: true });
  }
}

export function createPendingEvidence(
  sourceUri: string,
  metadata: EvidenceMetadata,
  userId?: string
): Promise<PendingEvidence> {
  return mutateQueue(async () => {
    await ensureEvidenceDirectory();
    const extension = metadata.mode === 'single' ? 'jpg' : 'mp4';
    const mediaName = `${metadata.captureId}.${extension}`;
    const mediaUri = `${EVIDENCE_DIRECTORY}${mediaName}`;
    await FileSystem.copyAsync({ from: sourceUri, to: mediaUri });

    const item: PendingEvidence = {
      id: metadata.captureId,
      userId,
      mode: metadata.mode,
      mediaUri,
      mediaName,
      mediaType: metadata.mode === 'single' ? 'image/jpeg' : 'video/mp4',
      createdAt: new Date().toISOString(),
      metadata,
    };
    const queue = await readQueueUnsafe();
    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify([...queue, item]));
    await FileSystem.deleteAsync(sourceUri, { idempotent: true }).catch(() => undefined);
    return item;
  });
}

export function listPendingEvidence(userId?: string): Promise<PendingEvidence[]> {
  return mutateQueue(async () => {
    const queue = await readQueueUnsafe();
    if (!userId) return queue;
    // Strictly isolate pending evidence to the active user account
    return queue.filter((candidate) => candidate.userId === userId);
  });
}

export function removePendingEvidence(id: string): Promise<void> {
  return mutateQueue(async () => {
    const queue = await readQueueUnsafe();
    const item = queue.find((candidate) => candidate.id === id);
    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queue.filter((candidate) => candidate.id !== id)));
    if (item) {
      await FileSystem.deleteAsync(item.mediaUri, { idempotent: true }).catch(() => undefined);
    }
  });
}

export async function getPendingEvidenceCount(userId?: string): Promise<number> {
  return (await listPendingEvidence(userId)).length;
}

export function clearUserPendingEvidence(userId?: string): Promise<void> {
  return mutateQueue(async () => {
    const queue = await readQueueUnsafe();
    const toRemove = userId
      ? queue.filter((c) => c.userId === userId || !c.userId)
      : queue;
    const toKeep = userId
      ? queue.filter((c) => c.userId && c.userId !== userId)
      : [];
    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(toKeep));
    for (const item of toRemove) {
      await FileSystem.deleteAsync(item.mediaUri, { idempotent: true }).catch(() => undefined);
    }
  });
}

export function pruneOrphanedEvidence(): Promise<void> {
  return mutateQueue(async () => {
    const queue = await readQueueUnsafe();
    const orphaned = queue.filter((c) => !c.userId);
    if (orphaned.length === 0) return;
    const kept = queue.filter((c) => Boolean(c.userId));
    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(kept));
    for (const item of orphaned) {
      await FileSystem.deleteAsync(item.mediaUri, { idempotent: true }).catch(() => undefined);
    }
    console.warn(`[EVIDENCE_QUEUE] Pruned ${orphaned.length} legacy orphaned drafts without account tag.`);
  });
}

export function clearAllPendingEvidence(): Promise<void> {
  return mutateQueue(async () => {
    const queue = await readQueueUnsafe();
    await AsyncStorage.removeItem(QUEUE_KEY);
    for (const item of queue) {
      await FileSystem.deleteAsync(item.mediaUri, { idempotent: true }).catch(() => undefined);
    }
  });
}
