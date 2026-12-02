"use client";

import React, { useState, useEffect, useCallback } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  fetchPotholesInBounds,
  searchAdministrativeAreas,
  BoundingBox,
  PotholeReport,
  AdministrativeOption,
} from "@/lib/serverApi";

// Dynamically import map so it runs purely in browser
const OsmMapWeb = dynamic(() => import("@/components/OsmMapWeb"), { ssr: false });

export default function PublicPortalPage() {
  const [reports, setReports] = useState<PotholeReport[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [district, setDistrict] = useState("");
  const [mandal, setMandal] = useState("");
  const [districtsList, setDistrictsList] = useState<AdministrativeOption[]>([]);
  const [stats, setStats] = useState({ total: 0, pending: 0, verified: 0, fixed: 0 });

  // Load initial district list
  useEffect(() => {
    searchAdministrativeAreas({ level: "district" })
      .then(setDistrictsList)
      .catch(() => {});
  }, []);

  const handleBoundsChange = useCallback(async (bbox: BoundingBox) => {
    setLoading(true);
    try {
      const data = await fetchPotholesInBounds(bbox);
      setReports(data);
      setStats({
        total: data.length,
        pending: data.filter((r) => r.status === "pending").length,
        verified: data.filter((r) => r.status === "verified").length,
        fixed: data.filter((r) => r.status === "fixed").length,
      });
    } catch {
      // Graceful fallback
    } finally {
      setLoading(false);
    }
  }, []);

  return (
    <div className="flex flex-col h-screen w-full bg-slate-900 text-slate-100 font-sans">
      {/* Top Navigation Header */}
      <header className="h-16 px-6 border-b border-slate-800 bg-slate-950 flex items-center justify-between z-10">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 rounded-lg bg-emerald-500 flex items-center justify-center font-bold text-slate-950">
            AP
          </div>
          <div>
            <h1 className="text-base font-semibold text-white tracking-tight">Pothole Reporter AP</h1>
            <p className="text-xs text-slate-400">Citizen Road Safety Portal</p>
          </div>
        </div>

        {/* Search & Scoping Controls */}
        <div className="flex items-center space-x-2">
          <select
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            className="bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded px-2.5 py-1.5 focus:outline-none focus:border-emerald-500"
          >
            <option value="">All Districts</option>
            {districtsList.map((d) => (
              <option key={d.id} value={d.name}>
                {d.name}
              </option>
            ))}
          </select>
          <Link
            href="/admin"
            className="bg-slate-800 hover:bg-slate-700 text-xs px-3 py-1.5 rounded text-slate-200 font-medium transition"
          >
            Officer Login
          </Link>
        </div>
      </header>

      {/* Main Map Workspace */}
      <div className="relative flex-1 w-full h-full overflow-hidden">
        <OsmMapWeb reports={reports} onBoundsChange={handleBoundsChange} height="100%" />

        {/* Floating Metrics Pill (Bottom-Center) */}
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 bg-slate-950/90 border border-slate-800 backdrop-blur rounded-xl px-5 py-3 shadow-2xl flex items-center space-x-6 z-[1000]">
          <div>
            <p className="text-[10px] uppercase font-bold text-slate-400">Total In View</p>
            <p className="text-lg font-bold text-white">{stats.total}</p>
          </div>
          <div className="h-6 w-px bg-slate-800" />
          <div>
            <p className="text-[10px] uppercase font-bold text-amber-400">Reported</p>
            <p className="text-lg font-bold text-amber-400">{stats.pending}</p>
          </div>
          <div className="h-6 w-px bg-slate-800" />
          <div>
            <p className="text-[10px] uppercase font-bold text-emerald-400">Verified</p>
            <p className="text-lg font-bold text-emerald-400">{stats.verified}</p>
          </div>
          <div className="h-6 w-px bg-slate-800" />
          <div>
            <p className="text-[10px] uppercase font-bold text-cyan-400">Fixed</p>
            <p className="text-lg font-bold text-cyan-400">{stats.fixed}</p>
          </div>
          {loading && (
            <div className="text-xs text-slate-400 animate-pulse flex items-center pl-2">
              Syncing...
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
