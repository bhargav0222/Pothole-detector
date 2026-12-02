import AsyncStorage from '@react-native-async-storage/async-storage';
import { PublicPotholeReport } from './mapApi';

const CACHE_KEY = '@pothole_map_cache_v1';
const CACHE_TTL_MS = 30 * 60 * 1000;

interface MapCacheEntry {
  savedAt: number;
  reports: PublicPotholeReport[];
  lastTenderedAt: string | null;
}

export async function saveMapCache(
  reports: PublicPotholeReport[],
  lastTenderedAt: string | null
): Promise<void> {
  try {
    const entry: MapCacheEntry = { savedAt: Date.now(), reports, lastTenderedAt };
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(entry));
  } catch {}
}

export async function loadMapCache(): Promise<MapCacheEntry | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const entry = JSON.parse(raw) as MapCacheEntry;
    if (Date.now() - entry.savedAt > CACHE_TTL_MS) return null;
    return entry;
  } catch { return null; }
}

export async function loadMapCacheIgnoringTtl(): Promise<MapCacheEntry | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as MapCacheEntry;
  } catch { return null; }
}
