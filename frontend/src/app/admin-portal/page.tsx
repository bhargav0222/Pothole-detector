"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  adminLogin,
  adminLogout,
  fetchAdminReports,
  updateReportStatus,
  dispatchTenderSync,
  getAuthToken,
  PotholeReport,
} from "@/lib/serverApi";

export default function AdminConsolePage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [email, setEmail] = useState("admin@pothole.gov.in");
  const [password, setPassword] = useState("Admin@123456");
  const [loginError, setLoginError] = useState("");
  const [reports, setReports] = useState<PotholeReport[]>([]);
  const [filter, setFilter] = useState<string>("pending");
  const [loading, setLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState("");

  useEffect(() => {
    if (getAuthToken()) {
      setIsAuthenticated(true);
      loadReports("pending");
    }
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    setLoading(true);
    try {
      await adminLogin(email, password);
      setIsAuthenticated(true);
      await loadReports(filter);
    } catch (err: any) {
      setLoginError(err.message || "Invalid credentials");
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await adminLogout();
    setIsAuthenticated(false);
    setReports([]);
  };

  const loadReports = async (statusFilter?: string) => {
    setLoading(true);
    try {
      const data = await fetchAdminReports(statusFilter);
      setReports(data);
    } catch (err: any) {
      if (err.message.includes("401")) {
        setIsAuthenticated(false);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleStatusUpdate = async (reportId: string, status: "verified" | "rejected" | "fixed") => {
    try {
      await updateReportStatus(reportId, status);
      setActionMessage(`Report marked as ${status}!`);
      setTimeout(() => setActionMessage(""), 3000);
      setReports((prev) => prev.filter((r) => r.id !== reportId));
    } catch (err: any) {
      alert("Failed to update status: " + err.message);
    }
  };

  const handleTenderSync = async () => {
    setLoading(true);
    try {
      const res = await dispatchTenderSync();
      setActionMessage(`Dispatched ${res.potholes_count} reports & ${res.tenders_count} tenders to contractor board!`);
      setTimeout(() => setActionMessage(""), 4000);
    } catch (err: any) {
      alert("Sync failed: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  // --- Login View ---
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4 font-sans text-slate-100">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-xl p-8 shadow-2xl">
          <div className="flex items-center space-x-3 mb-6">
            <div className="w-10 h-10 rounded-lg bg-emerald-500 flex items-center justify-center font-bold text-slate-950">
              AP
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">Officer Console Login</h1>
              <p className="text-xs text-slate-400">Road Transport & Safety Division</p>
            </div>
          </div>

          {loginError && (
            <div className="mb-4 p-3 bg-red-950/60 border border-red-800 text-red-200 text-xs rounded">
              {loginError}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Official Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold py-2.5 rounded transition text-sm disabled:opacity-50"
            >
              {loading ? "Verifying..." : "Sign In to Console"}
            </button>
          </form>

          <div className="mt-6 text-center">
            <Link href="/live-view" className="text-xs text-slate-400 hover:text-white transition">
              ← Back to Public Map
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // --- Admin Dashboard View ---
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans flex flex-col">
      {/* Header */}
      <header className="h-16 px-6 border-b border-slate-800 bg-slate-900 flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 rounded-lg bg-emerald-500 flex items-center justify-center font-bold text-slate-950">
            AP
          </div>
          <div>
            <h1 className="text-base font-semibold text-white">Officer Control Room</h1>
            <p className="text-xs text-slate-400">Pothole Verification & Tendering</p>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          <button
            onClick={handleTenderSync}
            disabled={loading}
            className="bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold text-xs px-3.5 py-2 rounded transition shadow"
          >
            Dispatch to Tender Board ➔
          </button>
          <button
            onClick={handleLogout}
            className="bg-slate-800 hover:bg-slate-700 text-xs px-3 py-2 rounded text-slate-300 font-medium transition"
          >
            Logout
          </button>
        </div>
      </header>

      {/* Main Review Workspace */}
      <div className="p-6 max-w-6xl w-full mx-auto flex-1">
        {actionMessage && (
          <div className="mb-4 p-3 bg-emerald-950/80 border border-emerald-700 text-emerald-200 text-sm rounded shadow">
            {actionMessage}
          </div>
        )}

        {/* Filter Bar */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex space-x-2">
            {["pending", "verified", "fixed"].map((st) => (
              <button
                key={st}
                onClick={() => {
                  setFilter(st);
                  loadReports(st);
                }}
                className={`text-xs px-4 py-2 rounded-lg capitalize font-medium transition ${
                  filter === st ? "bg-emerald-500 text-slate-950 font-bold" : "bg-slate-900 text-slate-400 hover:text-white"
                }`}
              >
                {st}
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-400">Total in queue: {reports.length}</p>
        </div>

        {/* Reports Grid */}
        {loading ? (
          <div className="text-center py-20 text-slate-400 text-sm">Loading reports from server...</div>
        ) : reports.length === 0 ? (
          <div className="text-center py-20 text-slate-500 text-sm bg-slate-900/50 rounded-xl border border-slate-800">
            No {filter} reports in queue.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {reports.map((report) => (
              <div key={report.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20">
                      {report.condition || "Pothole"}
                    </span>
                    <span className="text-xs text-slate-400 font-mono">
                      {Number(report.latitude).toFixed(4)}, {Number(report.longitude).toFixed(4)}
                    </span>
                  </div>

                  {/* Evidence Thumbnail */}
                  <div className="h-36 w-full bg-slate-950 rounded-lg overflow-hidden border border-slate-800 flex items-center justify-center my-2">
                    {report.image_url ? (
                      <img src={report.image_url} alt="Evidence" className="h-full w-full object-cover" />
                    ) : (
                      <span className="text-xs text-slate-500">Photo Key: {report.image_s3_key || "None"}</span>
                    )}
                  </div>

                  <p className="text-xs text-slate-300 mt-2">
                    <span className="font-semibold text-slate-400">Reporter:</span> {report.reporter_name || "Citizen"}
                  </p>
                  {report.address_notes && (
                    <p className="text-xs text-slate-400 mt-1 italic">{report.address_notes}</p>
                  )}
                </div>

                {/* Verification Actions */}
                <div className="flex items-center space-x-2 mt-4 pt-3 border-t border-slate-800">
                  <button
                    onClick={() => handleStatusUpdate(report.id, "verified")}
                    className="flex-1 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 py-1.5 rounded text-xs font-semibold transition"
                  >
                    ✓ Verify
                  </button>
                  <button
                    onClick={() => handleStatusUpdate(report.id, "rejected")}
                    className="flex-1 bg-red-600/20 hover:bg-red-600/30 text-red-300 border border-red-500/30 py-1.5 rounded text-xs font-semibold transition"
                  >
                    ✕ Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
