/**
 * 🚀 High-Performance Clean API Controller ("Ponytail Method")
 * Pure, lightweight, typed client connecting to the central backend.
 * Zero external bloat. Under 100 lines of robust code.
 */

import { getApiUrl } from "./serverConfig";

export interface BoundingBox {
  north: number;
  south: number;
  east: number;
  west: number;
}

export interface PotholeReport {
  id: string;
  latitude: number;
  longitude: number;
  status: "pending" | "verified" | "rejected" | "fixed" | string;
  condition?: "pothole" | "crack" | "unpaved_or_heavy_damage" | string;
  severity_score?: number | null;
  pothole_count?: number;
  evidence_count?: number;
  image_s3_key?: string | null;
  image_url?: string | null;
  reporter_name?: string;
  reporter_phone?: string;
  address_notes?: string;
  block_id?: string | null;
  created_at: string;
}

export interface AdministrativeOption {
  id: string;
  name: string;
  detail: string;
  type: string;
  latitude?: number;
  longitude?: number;
}

// Token management in memory / storage
const TOKEN_KEY = "pothole_auth_token";
export function getAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token: string | null) {
  if (typeof window === "undefined") return;
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Client-Platform": "web",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers as Record<string, string>),
  };

  const response = await fetch(`${getApiUrl()}${endpoint}`, {
    ...options,
    headers,
    credentials: "include",
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || data.message || `Request failed with status ${response.status}`);
  }
  return data as T;
}

// --- 1. Public Spatial & Area Endpoints ---

export async function fetchPotholesInBounds(bbox: BoundingBox): Promise<PotholeReport[]> {
  const query = new URLSearchParams({
    north: String(bbox.north),
    south: String(bbox.south),
    east: String(bbox.east),
    west: String(bbox.west),
  });
  const data = await request<{ reports?: PotholeReport[]; potholes?: PotholeReport[] }>(`/map/reports?${query}`);
  return data.reports || data.potholes || [];
}

export async function searchAdministrativeAreas(params: {
  level: "district" | "mandal" | "locality";
  query?: string;
  district?: string;
  mandal?: string;
}): Promise<AdministrativeOption[]> {
  const q = new URLSearchParams({
    level: params.level,
    state: "Andhra Pradesh",
    ...(params.query ? { query: params.query } : {}),
    ...(params.district ? { district: params.district } : {}),
    ...(params.mandal ? { mandal: params.mandal } : {}),
  });
  const data = await request<{ options?: AdministrativeOption[]; areas?: AdministrativeOption[] }>(`/map/areas/options?${q}`);
  return data.options || data.areas || [];
}

// --- 2. Admin Authentication & Verification Endpoints ---

export async function adminLogin(email: string, password: string) {
  const data = await request<{ user: any; accessToken: string }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  if (data?.accessToken) setAuthToken(data.accessToken);
  return data;
}

export async function adminLogout() {
  setAuthToken(null);
  try {
    await request("/auth/logout", { method: "POST" });
  } catch {
    // best-effort logout
  }
}

export interface AdminJurisdiction {
  district: string | null;
  mandal: string | null;
  level: "mandal" | "district" | "state";
  canDispatchTender: boolean;
  roleTitle: string;
}

export async function fetchAdminJurisdiction(): Promise<AdminJurisdiction> {
  return request<AdminJurisdiction>("/admin/jurisdiction");
}

export async function fetchAdminReports(status?: string, filters?: { district?: string; mandal?: string }): Promise<PotholeReport[]> {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (filters?.district) params.set("district", filters.district);
  if (filters?.mandal) params.set("mandal", filters.mandal);

  const q = params.toString() ? `?${params.toString()}` : "";
  const data = await request<{ reports: PotholeReport[] }>(`/admin/reports${q}`);
  return data.reports || [];
}

export async function updateReportStatus(reportId: string, status: "pending" | "verified" | "rejected" | "fixed") {
  return request(`/admin/reports/${reportId}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

export async function dispatchTenderSync(mandal?: string) {
  return request<{ success: boolean; message: string; potholes_count: number; tenders_count: number; error?: string }>(
    "/admin/tenders/dispatch",
    {
      method: "POST",
      body: JSON.stringify(mandal ? { mandal } : {}),
    }
  );
}

// --- 3. Live Server & Database Health Probe ---

export interface SystemHealthStatus {
  online: boolean;
  serverUrl: string;
  latencyMs: number;
  dbStatus: "connected" | "disconnected" | "checking";
  timestamp?: string;
  errorMessage?: string;
}

export async function checkSystemHealth(): Promise<SystemHealthStatus> {
  const start = performance.now();
  try {
    const res = await fetch("/api/health", {
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    const latencyMs = Math.round(performance.now() - start);
    const data = await res.json().catch(() => ({}));

    if (res.ok && data.status === "ok") {
      return {
        online: true,
        serverUrl: getApiUrl(),
        latencyMs,
        dbStatus: "connected",
        timestamp: data.timestamp,
      };
    }

    return {
      online: res.ok,
      serverUrl: getApiUrl(),
      latencyMs,
      dbStatus: "disconnected",
      errorMessage: data.message || "Database response unhealthy",
    };
  } catch (err: any) {
    return {
      online: false,
      serverUrl: getApiUrl(),
      latencyMs: Math.round(performance.now() - start),
      dbStatus: "disconnected",
      errorMessage: err.message || "Failed to reach server",
    };
  }
}

