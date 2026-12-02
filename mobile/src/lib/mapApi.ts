export interface MapBounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface MapCoordinate {
  latitude: number;
  longitude: number;
}

export interface MapArea {
  id: string;
  name: string;
  displayName: string;
  type: string;
  center: MapCoordinate;
  bounds: MapBounds;
  boundary: Record<string, unknown> | null;
}

export interface MapConfig {
  tileUrlTemplate: string;
  attribution: string;
  minZoom: number;
  maxZoom: number;
}

export interface PublicPotholeReport {
  id: string;
  latitude: number;
  longitude: number;
  status: 'pending' | 'verified' | 'fixed' | string;
  created_at: string;
  condition?: 'pothole' | 'crack' | 'unpaved_or_heavy_damage' | string;
  severity_score?: number | null;
  pothole_count?: number;
  confidence?: number | null;
  evidence_count?: number;
  image_s3_key?: string | null;
}

export interface MapReportsResponse {
  reports: PublicPotholeReport[];
  lastTenderedAt: string | null;
}

export type AdministrativeLevel = 'district' | 'mandal' | 'locality';

export interface AdministrativeAreaOption {
  id: string;
  name: string;
  detail: string;
  type: string;
  latitude: number;
  longitude: number;
}

import { DEFAULT_API_URL } from '../constants/api';
export { DEFAULT_API_URL };
const apiUrl = (process.env.EXPO_PUBLIC_API_URL || DEFAULT_API_URL).replace(/\/$/, '');

const onlineBaseMapConfig: MapConfig = {
  tileUrlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '(c) OpenStreetMap contributors',
  minZoom: 3,
  maxZoom: 19,
};

function fallbackArea(coordinate: MapCoordinate): MapArea {
  return {
    id: 'current-location',
    name: 'Current location',
    displayName: 'Current location',
    type: 'nearby',
    center: coordinate,
    bounds: {
      south: coordinate.latitude - 0.25,
      north: coordinate.latitude + 0.25,
      west: coordinate.longitude - 0.25,
      east: coordinate.longitude + 0.25,
    },
    boundary: null,
  };
}

function requireApiUrl() {
  if (!apiUrl) {
    throw new Error('Map server is not configured. Set EXPO_PUBLIC_API_URL before building the app.');
  }

  return apiUrl;
}

export function hasMapServer() {
  return Boolean(apiUrl);
}

async function request<T>(path: string): Promise<T> {
  const response = await fetch(`${requireApiUrl()}${path}`);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body.error || body.message || 'Map server request failed');
  }

  return body as T;
}

export async function getMapConfig() {
  if (!apiUrl) return onlineBaseMapConfig;
  try {
    const serverConfig = await request<MapConfig>('/map/config');
    if (!serverConfig.tileUrlTemplate || serverConfig.tileUrlTemplate.includes('cartocdn.com')) {
      return onlineBaseMapConfig;
    }
    return serverConfig;
  } catch {
    return onlineBaseMapConfig;
  }
}

export async function getCurrentArea(coordinate: MapCoordinate) {
  if (!apiUrl) return Promise.resolve({ area: fallbackArea(coordinate) });
  const params = new URLSearchParams({
    latitude: String(coordinate.latitude),
    longitude: String(coordinate.longitude),
  });
  try {
    return await request<{ area: MapArea }>(`/map/areas/current?${params}`);
  } catch {
    return { area: fallbackArea(coordinate) };
  }
}

export function searchMapAreas(input: {
  state: string;
  district: string;
  mandal?: string;
  locality: string;
  type: 'city' | 'village' | 'mandal' | 'municipality' | 'panchayat';
}) {
  const params = new URLSearchParams(input);
  return request<{ areas: MapArea[] }>(`/map/areas/search?${params}`);
}

export function getAdministrativeAreaOptions(input: {
  level: AdministrativeLevel;
  state: string;
  district?: string;
  mandal?: string;
  query?: string;
}) {
  if (!apiUrl) return Promise.resolve({ options: [] as AdministrativeAreaOption[] });
  const params = new URLSearchParams();
  params.set('level', input.level);
  params.set('state', input.state);
  if (input.district) params.set('district', input.district);
  if (input.mandal) params.set('mandal', input.mandal);
  if (input.query) params.set('query', input.query);
  return request<{ options: AdministrativeAreaOption[] }>(`/map/areas/options?${params}`);
}

export async function getMapReports(bounds: MapBounds): Promise<MapReportsResponse & { fromCache?: boolean }> {
  if (!apiUrl) return { reports: [], lastTenderedAt: null };
  const params = new URLSearchParams({
    south: String(bounds.south),
    west: String(bounds.west),
    north: String(bounds.north),
    east: String(bounds.east),
  });
  try {
    const result = await request<MapReportsResponse>(`/map/reports?${params}`);
    // Save to AsyncStorage cache on success (imported lazily to avoid top-level await)
    import('./mapCache').then(({ saveMapCache }) => {
      void saveMapCache(result.reports, result.lastTenderedAt);
    }).catch(() => undefined);
    return result;
  } catch (err) {
    // Offline fallback: try the cache
    try {
      const { loadMapCacheIgnoringTtl } = await import('./mapCache');
      const cached = await loadMapCacheIgnoringTtl();
      if (cached) {
        return { reports: cached.reports, lastTenderedAt: cached.lastTenderedAt, fromCache: true };
      }
    } catch {
      // ignore cache error
    }
    throw err;
  }
}
