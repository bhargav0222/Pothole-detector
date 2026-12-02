import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert } from 'react-native';
import { CitizenReportItem, CitizenReportStatus } from './reportsApi';

function getStatusCacheKey(userId?: string) {
  return userId ? `@pothole_report_statuses_v1:${userId}` : '@pothole_report_statuses_v1';
}

type StatusSnapshot = Record<string, CitizenReportStatus>;

export async function loadTrackedStatuses(userId?: string): Promise<StatusSnapshot> {
  try {
    const raw = await AsyncStorage.getItem(getStatusCacheKey(userId));
    if (!raw) return {};
    return JSON.parse(raw) as StatusSnapshot;
  } catch {
    return {};
  }
}

export async function saveTrackedStatuses(reports: CitizenReportItem[], userId?: string): Promise<void> {
  const snapshot: StatusSnapshot = {};
  for (const report of reports) {
    if (report.source === 'server') {
      snapshot[report.id] = report.status;
    }
  }
  await AsyncStorage.setItem(getStatusCacheKey(userId), JSON.stringify(snapshot));
}

interface StatusChange {
  id: string;
  from: CitizenReportStatus;
  to: CitizenReportStatus;
}

function describeChange(change: StatusChange, report?: CitizenReportItem): { title: string; message: string } | null {
  if (change.from === 'pending' && change.to === 'verified') {
    const isDuplicate =
      report?.is_duplicate !== undefined
        ? Boolean(report.is_duplicate)
        : report?.deduplicationState === 'reused';
    if (isDuplicate) {
      return {
        title: '📌 Pothole Already Detected',
        message: 'This pothole was already on record. Your photo matched an existing road pin and was saved as supporting evidence.',
      };
    }
    return {
      title: '✅ New Pothole Verified',
      message: 'Your report was confirmed by AI — it has been added as a new pin to the active pothole map.',
    };
  }
  if (change.from === 'pending' && change.to === 'rejected') {
    return {
      title: 'Pothole Not Detected',
      message: 'The AI could not confirm a pothole in your photo. Try capturing a clearer, closer image.',
    };
  }
  if (change.to === 'fixed') {
    return {
      title: '🎉 Pothole Fixed!',
      message: 'Repair work has been recorded at the location you reported. Great work!',
    };
  }
  return null;
}

export async function diffAndNotify(reports: CitizenReportItem[], userId?: string): Promise<StatusChange[]> {
  const previous = await loadTrackedStatuses(userId);
  const changes: StatusChange[] = [];

  for (const report of reports) {
    if (report.source !== 'server') continue;
    const prev = previous[report.id];
    if (prev && prev !== report.status) {
      changes.push({ id: report.id, from: prev, to: report.status });
    }
  }

  for (const change of changes) {
    const report = reports.find((r) => r.id === change.id);
    const description = describeChange(change, report);
    if (description) {
      Alert.alert(description.title, description.message, [{ text: 'Got it', style: 'default' }]);
      break;
    }
  }

  await saveTrackedStatuses(reports, userId);
  return changes;
}
