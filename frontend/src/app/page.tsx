"use client";

import React, { useState, useEffect, useCallback } from "react";
import dynamic from "next/dynamic";
import {
  fetchPotholesInBounds,
  searchAdministrativeAreas,
  adminLogin,
  adminLogout,
  fetchAdminReports,
  updateReportStatus,
  dispatchTenderSync,
  fetchAdminJurisdiction,
  AdminJurisdiction,
  getAuthToken,
  checkSystemHealth,
  SystemHealthStatus,
  BoundingBox,
  PotholeReport,
  AdministrativeOption,
} from "@/lib/serverApi";
import { DEFAULT_BACKEND_URL } from "@/lib/serverConfig";

// Load OpenStreetMap dynamically with zero SSR
const OsmMapWeb = dynamic(() => import("@/components/OsmMapWeb"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full min-h-[500px] bg-slate-900 flex items-center justify-center text-slate-400 text-sm">
      Loading OpenStreetMap...
    </div>
  ),
});

export default function TestPortalPage() {
  const [activeTab, setActiveTab] = useState<"public" | "admin">("public");

  // --- Public State ---
  const [reports, setReports] = useState<PotholeReport[]>([]);
  const [districts, setDistricts] = useState<AdministrativeOption[]>([]);
  const [selectedDistrict, setSelectedDistrict] = useState("");
  const [mapCenter, setMapCenter] = useState<[number, number]>([16.5062, 80.648]);
  const [mapZoom, setMapZoom] = useState(12);
  const [mapLoading, setMapLoading] = useState(false);

  // --- Admin State ---
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [email, setEmail] = useState("admin@pothole.gov.in");
  const [password, setPassword] = useState("Admin@123456");
  const [adminReports, setAdminReports] = useState<PotholeReport[]>([]);
  const [adminFilter, setAdminFilter] = useState("pending");
  const [adminLoading, setAdminLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [jurisdiction, setJurisdiction] = useState<AdminJurisdiction | null>(null);
  const [targetMandal, setTargetMandal] = useState("Mangalagiri");

  // --- Realtime System & Database Health State ---
  const [health, setHealth] = useState<SystemHealthStatus | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [showHealthModal, setShowHealthModal] = useState(false);

  const refreshHealth = useCallback(async () => {
    setCheckingHealth(true);
    try {
      const res = await checkSystemHealth();
      setHealth(res);
    } catch {
      setHealth({
        online: false,
        serverUrl: DEFAULT_BACKEND_URL,
        latencyMs: 0,
        dbStatus: "disconnected",
        errorMessage: "Server unreachable",
      });
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  // Poll health on mount and every 15s (only when active tab is visible to avoid unnecessary requests)
  useEffect(() => {
    refreshHealth();
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        refreshHealth();
      }
    }, 15000);
    return () => clearInterval(interval);
  }, [refreshHealth]);

  // Initial Load
  const loadAdminJurisdiction = async () => {
    try {
      const j = await fetchAdminJurisdiction();
      setJurisdiction(j);
      if (j.mandal) setTargetMandal(j.mandal);
    } catch {
      // Ignored
    }
  };

  useEffect(() => {
    if (getAuthToken()) {
      setIsLoggedIn(true);
      loadAdminJurisdiction();
    }
    searchAdministrativeAreas({ level: "district" })
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) {
          setDistricts(data);
        }
      })
      .catch(() => {});
  }, []);

  // Map Bounds Trigger
  const handleBoundsChange = useCallback(async (bbox: BoundingBox) => {
    setMapLoading(true);
    try {
      const data = await fetchPotholesInBounds(bbox);
      setReports(data);
    } catch {
      // Fallback
    } finally {
      setMapLoading(false);
    }
  }, []);

  // District Selection Centering
  const handleDistrictChange = (name: string) => {
    setSelectedDistrict(name);
    const found = districts.find((d) => d.name === name);
    if (found && found.latitude && found.longitude) {
      setMapCenter([found.latitude, found.longitude]);
      setMapZoom(13);
    }
  };

  // Admin Actions
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg("Logging in...");
    try {
      await adminLogin(email, password);
      setIsLoggedIn(true);
      setStatusMsg("Logged in successfully!");
      await loadAdminJurisdiction();
      loadAdminReports(adminFilter);
    } catch (err: any) {
      setStatusMsg("Login failed: " + err.message);
    }
  };

  const loadAdminReports = async (status: string) => {
    setAdminLoading(true);
    try {
      const data = await fetchAdminReports(status);
      setAdminReports(data);
    } catch (err: any) {
      setStatusMsg("Failed to load reports: " + err.message);
    } finally {
      setAdminLoading(false);
    }
  };

  const handleUpdate = async (id: string, st: "verified" | "rejected" | "fixed") => {
    try {
      await updateReportStatus(id, st);
      setStatusMsg(`Report ${id.slice(0, 6)} marked as ${st}!`);
      setAdminReports((prev) => prev.filter((r) => r.id !== id));
    } catch (err: any) {
      alert("Error: " + err.message);
    }
  };

  const handleTenderDispatch = async () => {
    if (jurisdiction?.level === "district") {
      setStatusMsg(`Access Denied: District Officers (${jurisdiction.district}) have supervisory observer access only.`);
      alert(
        `🏛️ District Supervisory Observer Mode:\n\n` +
        `As District Officer for ${jurisdiction.district}, you supervise overall district operations.\n\n` +
        `Administrative Rule: Tender batches must be dispatched by the respective Mandal Administrative Officer.`
      );
      return;
    }

    setStatusMsg(`Dispatching verified potholes to tender board for ${targetMandal}...`);
    try {
      const res = await dispatchTenderSync(targetMandal);
      if (res.success) {
        setStatusMsg(`Dispatched! ${res.potholes_count} potholes sent to contractor board for Mandal: ${targetMandal}.`);
        loadAdminReports(adminFilter);
      } else {
        setStatusMsg("Dispatch failed: " + (res.error || res.message));
      }
    } catch (err: any) {
      setStatusMsg("Sync error: " + err.message);
    }
  };

  return (
    <div className="min-h-screen w-full bg-slate-950 text-slate-100 flex flex-col font-sans">
      {/* Test Bar / Realtime Server & Database Status */}
      <div className="bg-slate-900 border-b border-slate-800 px-4 py-2 text-xs flex items-center justify-between text-slate-400 z-20">
        <div className="flex items-center space-x-3">
          <div className="flex items-center space-x-1.5">
            <span>Target Server:</span>
            <code className="text-emerald-400 bg-slate-950 px-2 py-0.5 rounded border border-slate-800 font-mono text-[11px]">
              {DEFAULT_BACKEND_URL}
            </code>
          </div>

          {/* Interactive Realtime Status Pill Button */}
          <button
            onClick={() => setShowHealthModal(true)}
            className={`flex items-center space-x-2 px-2.5 py-1 rounded-full text-[11px] font-semibold transition border cursor-pointer ${
              checkingHealth
                ? "bg-amber-950/40 border-amber-800/60 text-amber-300"
                : health?.online && health?.dbStatus === "connected"
                ? "bg-emerald-950/60 border-emerald-700/80 text-emerald-300 hover:bg-emerald-900/60"
                : health?.online
                ? "bg-amber-950/60 border-amber-700/80 text-amber-300 hover:bg-amber-900/60"
                : "bg-rose-950/60 border-rose-700/80 text-rose-300 hover:bg-rose-900/60"
            }`}
            title="Click to view real-time server & database connectivity diagnostics"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                checkingHealth
                  ? "bg-amber-400 animate-spin"
                  : health?.online && health?.dbStatus === "connected"
                  ? "bg-emerald-400 animate-pulse"
                  : health?.online
                  ? "bg-amber-400"
                  : "bg-rose-400"
              }`}
            />
            <span>
              {checkingHealth
                ? "Checking..."
                : health?.online && health?.dbStatus === "connected"
                ? `Server: Live • DB: Connected (${health.latencyMs}ms)`
                : health?.online
                ? `Server: Live • DB: Disconnected (${health.latencyMs}ms)`
                : "Server: Offline / Disconnected"}
            </span>
            <span className="text-[10px] opacity-75 underline ml-1">View Details ↗</span>
          </button>
        </div>

        <div className="flex items-center space-x-3">
          {statusMsg && <span className="text-amber-400 font-medium">{statusMsg}</span>}
          <button
            onClick={() => refreshHealth()}
            disabled={checkingHealth}
            className="text-[11px] text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 px-2.5 py-1 rounded border border-slate-700 disabled:opacity-50 transition cursor-pointer"
          >
            {checkingHealth ? "Pinging..." : "⚡ Ping Server"}
          </button>
        </div>
      </div>

      {/* Main Navigation Tabs */}
      <header className="h-14 px-4 bg-slate-900 border-b border-slate-800 flex items-center justify-between z-20">
        <div className="flex items-center space-x-3">
          <span className="font-bold text-emerald-400 tracking-wider text-sm">POTHOLE PORTAL</span>
          <div className="flex space-x-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
            <button
              onClick={() => setActiveTab("public")}
              className={`text-xs px-3 py-1 rounded font-medium transition ${
                activeTab === "public" ? "bg-emerald-500 text-slate-950 font-bold" : "text-slate-400 hover:text-white"
              }`}
            >
              Public Map View
            </button>
            <button
              onClick={() => {
                setActiveTab("admin");
                if (isLoggedIn) loadAdminReports(adminFilter);
              }}
              className={`text-xs px-3 py-1 rounded font-medium transition ${
                activeTab === "admin" ? "bg-emerald-500 text-slate-950 font-bold" : "text-slate-400 hover:text-white"
              }`}
            >
              Admin Console {isLoggedIn && "(Active)"}
            </button>
          </div>
        </div>

        {activeTab === "public" && (
          <div className="flex items-center space-x-2 text-xs">
            <span>Filter District:</span>
            <select
              value={selectedDistrict}
              onChange={(e) => handleDistrictChange(e.target.value)}
              className="bg-slate-950 border border-slate-700 text-slate-200 px-2.5 py-1 rounded focus:outline-none focus:border-emerald-500"
            >
              <option value="">All Regions</option>
              {districts.map((d) => (
                <option key={d.id} value={d.name}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </header>

      {/* TAB 1: Public Map View */}
      {activeTab === "public" && (
        <div className="relative w-full flex-1 h-[calc(100vh-104px)] min-h-[500px]">
          <OsmMapWeb
            reports={reports}
            center={mapCenter}
            zoom={mapZoom}
            onBoundsChange={handleBoundsChange}
            height="100%"
          />

          {/* Floating Live Metrics Card */}
          <div className="absolute bottom-6 left-6 bg-slate-950/90 border border-slate-800 rounded-lg p-3 text-xs shadow-xl backdrop-blur z-[1000] flex space-x-4">
            <div>
              <p className="text-[10px] uppercase text-slate-500 font-bold">In View</p>
              <p className="font-bold text-white text-base">{reports.length}</p>
            </div>
            <div className="w-px bg-slate-800" />
            <div>
              <p className="text-[10px] uppercase text-amber-500 font-bold">Pending</p>
              <p className="font-bold text-amber-400 text-base">{reports.filter((r) => r.status === "pending").length}</p>
            </div>
            <div className="w-px bg-slate-800" />
            <div>
              <p className="text-[10px] uppercase text-emerald-500 font-bold">Verified</p>
              <p className="font-bold text-emerald-400 text-base">{reports.filter((r) => r.status === "verified").length}</p>
            </div>
            {mapLoading && <div className="text-slate-400 self-center pl-2 animate-pulse">Syncing...</div>}
          </div>

          {/* Zoom Instruction Banner */}
          <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-slate-900/90 border border-slate-800 px-4 py-1.5 rounded-full text-[11px] text-slate-300 shadow z-[1000]">
            💡 Zoom in closer (Zoom ≥ 13) to see exact road defect pins.
          </div>
        </div>
      )}

      {/* TAB 2: Admin Console */}
      {activeTab === "admin" && (
        <div className="flex-1 p-6 max-w-5xl mx-auto w-full z-10">
          {!isLoggedIn ? (
            <div className="max-w-sm mx-auto mt-12 bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-2xl">
              <h2 className="text-base font-bold text-white mb-1">Admin Officer Login</h2>
              <p className="text-xs text-slate-400 mb-4">Test admin review and verification controls</p>

              <form onSubmit={handleLogin} className="space-y-3">
                <div>
                  <label className="text-xs text-slate-300 block mb-1">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 px-3 py-1.5 rounded text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-300 block mb-1">Password</label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 px-3 py-1.5 rounded text-xs text-white"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold py-2 rounded text-xs transition"
                >
                  Log In
                </button>
              </form>
            </div>
          ) : (
            <div>
              {/* Administrative Jurisdiction Scope Bar */}
              <div className="mb-4 p-3 bg-slate-900 border border-slate-800 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center space-x-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-cyan-400"></span>
                  <span className="text-slate-400 font-medium">Logged Jurisdiction:</span>
                  <span className="bg-slate-950 px-2 py-0.5 rounded border border-slate-800 text-cyan-300 font-semibold">
                    {jurisdiction?.roleTitle || "Mandal Officer (Operational & Tendering Authority)"}
                  </span>
                  <span className="text-slate-500 text-[11px]">
                    {jurisdiction?.level === "district"
                      ? "• Supervisory Observer (Read-only for tendering)"
                      : "• Operational Authority (Can verify & dispatch tenders)"}
                  </span>
                </div>

                {/* Role Simulator Switcher for Testing */}
                <div className="flex items-center space-x-1.5 bg-slate-950 p-1 rounded-lg border border-slate-800 text-[11px]">
                  <span className="text-slate-500 px-1 font-bold uppercase text-[9px]">Simulate Role:</span>
                  <button
                    type="button"
                    onClick={() =>
                      setJurisdiction({
                        district: "Guntur",
                        mandal: "Mangalagiri",
                        level: "mandal",
                        canDispatchTender: true,
                        roleTitle: "Mandal Officer (Mangalagiri)",
                      })
                    }
                    className={`px-2 py-0.5 rounded transition ${
                      jurisdiction?.level === "mandal" ? "bg-emerald-600 text-slate-950 font-bold" : "text-slate-400 hover:text-white"
                    }`}
                  >
                    🏢 Mandal (Action)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setJurisdiction({
                        district: "Guntur",
                        mandal: null,
                        level: "district",
                        canDispatchTender: false,
                        roleTitle: "District Supervisory Officer (Guntur)",
                      })
                    }
                    className={`px-2 py-0.5 rounded transition ${
                      jurisdiction?.level === "district" ? "bg-amber-600 text-slate-950 font-bold" : "text-slate-400 hover:text-white"
                    }`}
                  >
                    🏛️ District (Observer)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setJurisdiction({
                        district: null,
                        mandal: null,
                        level: "state",
                        canDispatchTender: true,
                        roleTitle: "State Super Administrator",
                      })
                    }
                    className={`px-2 py-0.5 rounded transition ${
                      jurisdiction?.level === "state" ? "bg-cyan-600 text-slate-950 font-bold" : "text-slate-400 hover:text-white"
                    }`}
                  >
                    🌐 State (Full)
                  </button>
                </div>
              </div>

              {/* Top Admin Controls */}
              <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-800">
                <div className="flex space-x-2">
                  {["pending", "verified", "fixed"].map((st) => (
                    <button
                      key={st}
                      onClick={() => {
                        setAdminFilter(st);
                        loadAdminReports(st);
                      }}
                      className={`text-xs px-3 py-1.5 rounded capitalize font-medium transition ${
                        adminFilter === st
                          ? "bg-emerald-500 text-slate-950 font-bold"
                          : "bg-slate-900 text-slate-400 hover:text-white"
                      }`}
                    >
                      {st} ({adminReports.length})
                    </button>
                  ))}
                </div>

                <div className="flex items-center space-x-3">
                  {/* Tendering Button: Context-Aware based on Role */}
                  {jurisdiction?.level === "district" ? (
                    <button
                      onClick={handleTenderDispatch}
                      className="bg-amber-950/60 border border-amber-700/80 hover:bg-amber-900/60 text-amber-300 text-xs px-3 py-1.5 rounded transition font-medium flex items-center space-x-1 cursor-pointer"
                      title="District Officers have supervisory access. Tendering is dispatched by Mandal Officers."
                    >
                      <span>🏛️ District Observer (Tendering: Mandal Only)</span>
                    </button>
                  ) : (
                    <button
                      onClick={handleTenderDispatch}
                      className="bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold text-xs px-3 py-1.5 rounded transition cursor-pointer"
                    >
                      ⚡ Dispatch Verified to Tenders ({targetMandal}) ➔
                    </button>
                  )}

                  <button
                    onClick={() => {
                      adminLogout();
                      setIsLoggedIn(false);
                      setJurisdiction(null);
                    }}
                    className="bg-slate-800 text-xs text-slate-300 px-3 py-1.5 rounded hover:bg-slate-700 cursor-pointer"
                  >
                    Logout
                  </button>
                </div>
              </div>

              {/* Reports List */}
              {adminLoading ? (
                <div className="text-center py-16 text-slate-500 text-xs">Loading queue...</div>
              ) : adminReports.length === 0 ? (
                <div className="text-center py-16 text-slate-500 text-xs bg-slate-900/50 rounded-lg border border-slate-800">
                  No {adminFilter} reports found on the server.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {adminReports.map((r) => (
                    <div key={r.id} className="bg-slate-900 border border-slate-800 rounded-lg p-3 text-xs flex flex-col justify-between">
                      <div>
                        <div className="flex justify-between items-center mb-1">
                          <span className="font-bold text-amber-400 capitalize">{r.condition || "Pothole"}</span>
                          <span className="text-slate-500 text-[10px]">
                            {Number(r.latitude).toFixed(4)}, {Number(r.longitude).toFixed(4)}
                          </span>
                        </div>
                        {r.image_url ? (
                          <img src={r.image_url} alt="Defect" className="w-full h-32 object-cover rounded my-1.5 border border-slate-800" />
                        ) : (
                          <div className="w-full h-24 bg-slate-950 rounded flex items-center justify-center text-slate-600 text-[10px] my-1.5">
                            Photo key: {r.image_s3_key || "None"}
                          </div>
                        )}
                        <p className="text-slate-400 text-[11px] mt-1">Reporter: {r.reporter_name || "Citizen"}</p>
                      </div>

                      {/* Action Buttons */}
                      <div className="flex space-x-2 mt-3 pt-2 border-t border-slate-800">
                        <button
                          onClick={() => handleUpdate(r.id, "verified")}
                          className="flex-1 bg-emerald-600/30 hover:bg-emerald-600/50 text-emerald-300 py-1 rounded font-semibold text-[11px]"
                        >
                          Verify
                        </button>
                        <button
                          onClick={() => handleUpdate(r.id, "rejected")}
                          className="flex-1 bg-red-600/30 hover:bg-red-600/50 text-red-300 py-1 rounded font-semibold text-[11px]"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Real-time Diagnostics & Database Connection Modal */}
      {showHealthModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-xl p-6 shadow-2xl relative text-xs">
            {/* Close Button */}
            <button
              onClick={() => setShowHealthModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 w-7 h-7 rounded-full flex items-center justify-center text-sm cursor-pointer"
            >
              ✕
            </button>

            {/* Header */}
            <div className="flex items-center space-x-3 mb-5">
              <div
                className={`w-3.5 h-3.5 rounded-full ${
                  health?.online && health?.dbStatus === "connected"
                    ? "bg-emerald-400 animate-pulse"
                    : health?.online
                    ? "bg-amber-400"
                    : "bg-rose-500"
                }`}
              />
              <div>
                <h3 className="text-base font-bold text-white">System & Database Real-Time Diagnostics</h3>
                <p className="text-[11px] text-slate-400">Live operational telemetry between Browser, AWS EC2, and PostgreSQL</p>
              </div>
            </div>

            {/* Status Cards */}
            <div className="grid grid-cols-2 gap-3 mb-5">
              {/* Server Card */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
                <div className="flex justify-between items-center mb-1.5">
                  <span className="text-[10px] uppercase font-bold text-slate-400">AWS EC2 Server</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      health?.online ? "bg-emerald-950 text-emerald-400 border border-emerald-800" : "bg-rose-950 text-rose-400 border border-rose-800"
                    }`}
                  >
                    {health?.online ? "ONLINE" : "OFFLINE"}
                  </span>
                </div>
                <div className="space-y-1 text-slate-300">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-500">Elastic IP:</span>
                    <span className="font-mono text-emerald-400">3.24.13.80:4000</span>
                  </div>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-500">Round-trip Latency:</span>
                    <span className="font-semibold text-white">{health?.latencyMs ?? 0} ms</span>
                  </div>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-500">Process Manager:</span>
                    <span className="text-slate-300">PM2 (0.0.0.0:4000)</span>
                  </div>
                </div>
              </div>

              {/* Database Card */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
                <div className="flex justify-between items-center mb-1.5">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Database Engine</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      health?.dbStatus === "connected"
                        ? "bg-emerald-950 text-emerald-400 border border-emerald-800"
                        : "bg-rose-950 text-rose-400 border border-rose-800"
                    }`}
                  >
                    {health?.dbStatus === "connected" ? "CONNECTED" : "DISCONNECTED"}
                  </span>
                </div>
                <div className="space-y-1 text-slate-300">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-500">Engine:</span>
                    <span className="font-medium text-white">PostgreSQL + PostGIS</span>
                  </div>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-500">Driver / ORM:</span>
                    <span className="text-slate-300">Prisma Client Pool</span>
                  </div>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-500">Health Query:</span>
                    <span className="font-mono text-[10px] text-amber-400">SELECT 1 (Live)</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Architecture Flow Diagram */}
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 mb-4">
              <span className="text-[10px] uppercase font-bold text-slate-400 block mb-2">
                Real-Time Request & Database Pipeline
              </span>
              <div className="grid grid-cols-4 gap-2 text-center text-[10px]">
                <div className="bg-slate-900 border border-slate-800 p-2 rounded-lg">
                  <div className="text-slate-400 font-bold mb-0.5">1. Browser</div>
                  <div className="text-slate-500">Next.js Client</div>
                </div>
                <div className="bg-slate-900 border border-slate-800 p-2 rounded-lg">
                  <div className="text-slate-400 font-bold mb-0.5">2. Reverse Proxy</div>
                  <div className="text-emerald-400 font-mono">/api/health</div>
                </div>
                <div className="bg-slate-900 border border-slate-800 p-2 rounded-lg">
                  <div className="text-slate-400 font-bold mb-0.5">3. AWS EC2</div>
                  <div className="text-emerald-400 font-mono">:4000 (Express)</div>
                </div>
                <div className="bg-slate-900 border border-slate-800 p-2 rounded-lg">
                  <div className="text-slate-400 font-bold mb-0.5">4. PostgreSQL</div>
                  <div className="text-cyan-400 font-mono">Prisma + PostGIS</div>
                </div>
              </div>
            </div>

            {/* Explanatory Details */}
            <div className="bg-slate-950/40 border border-slate-800/80 rounded-xl p-3 text-slate-400 space-y-1.5 text-[11px] mb-5">
              <p>
                <strong className="text-slate-200">How the Database is Connected:</strong>
              </p>
              <ul className="list-disc pl-4 space-y-1 text-slate-400">
                <li>
                  The backend service on AWS EC2 holds an active, encrypted connection pool to the Supabase PostgreSQL database using <code className="text-emerald-400">Prisma ORM</code>.
                </li>
                <li>
                  Every time you open the website or click <strong className="text-slate-300">Ping Server</strong>, the backend executes an immediate spatial and health query (<code className="text-amber-300 font-mono">prisma.$queryRaw\`SELECT 1\`</code>).
                </li>
                <li>
                  When exploring the map, coordinate bounds are sent to PostGIS (<code className="text-cyan-400 font-mono">ST_MakeEnvelope</code>) which filters road defects in under 50ms.
                </li>
              </ul>
            </div>

            {/* Modal Footer Controls */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-800">
              <span className="text-[11px] text-slate-500">
                Auto-polls every 15s • Last verified: {health?.timestamp ? new Date(health.timestamp).toLocaleTimeString() : "Just now"}
              </span>
              <div className="flex space-x-2">
                <button
                  onClick={() => refreshHealth()}
                  disabled={checkingHealth}
                  className="bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold px-3 py-1.5 rounded-lg text-xs transition disabled:opacity-50 cursor-pointer"
                >
                  {checkingHealth ? "Checking..." : "⚡ Ping Server & DB Now"}
                </button>
                <button
                  onClick={() => setShowHealthModal(false)}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 py-1.5 rounded-lg text-xs transition cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
