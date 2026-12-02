import AsyncStorage from '@react-native-async-storage/async-storage';
import { CitizenAuthResult, CitizenProfile } from './citizenAuth';

const SESSION_KEY = '@pothole-reporter/citizen-session';

export interface CitizenSession {
  user: CitizenProfile;
  name: string;
  signedInAt: string;
  accessToken?: string;
  refreshToken?: string;
}

export async function readCitizenSession(): Promise<CitizenSession | null> {
  const stored = await AsyncStorage.getItem(SESSION_KEY);

  if (!stored) {
    return null;
  }

  try {
    const parsed = JSON.parse(stored) as CitizenSession;
    // Security Phase 2: Defensive JWT structure validation
    if (parsed.accessToken && (typeof parsed.accessToken !== 'string' || parsed.accessToken.split('.').length !== 3)) {
      await AsyncStorage.removeItem(SESSION_KEY);
      return null;
    }
    if (!parsed.user) {
      parsed.user = {
        id: 'legacy-citizen',
        name: parsed.name || 'Citizen',
        phone: null,
        email: null,
        state: 'Andhra Pradesh',
        district: null,
        locality: null,
      };
      await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(parsed));
    }
    return parsed;
  } catch {
    await AsyncStorage.removeItem(SESSION_KEY);
    return null;
  }
}

export async function saveCitizenSession(auth: CitizenAuthResult) {
  const session: CitizenSession = {
    user: auth.user,
    name: auth.user.name.trim(),
    signedInAt: new Date().toISOString(),
    accessToken: auth.accessToken,
    refreshToken: auth.refreshToken,
  };

  await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return session;
}

export async function updateStoredCitizenProfile(session: CitizenSession, user: CitizenProfile) {
  const nextSession: CitizenSession = { ...session, name: user.name, user };
  await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(nextSession));
  return nextSession;
}

export async function clearCitizenSession() {
  await AsyncStorage.removeItem(SESSION_KEY);
  // Security Phase 3: Deep hygiene scrub of cached tracking snapshots
  try {
    const keys = await AsyncStorage.getAllKeys();
    const statusKeys = keys.filter((k) => k.startsWith('@pothole_report_statuses_v1'));
    if (statusKeys.length > 0) {
      await AsyncStorage.multiRemove(statusKeys);
    }
  } catch {
    // ignore cleanup error
  }
}
