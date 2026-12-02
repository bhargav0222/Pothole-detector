"use client";

import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { BoundingBox, PotholeReport } from "@/lib/serverApi";

interface OsmMapWebProps {
  reports: PotholeReport[];
  center?: [number, number];
  zoom?: number;
  onBoundsChange?: (bounds: BoundingBox) => void;
  height?: string | number;
}

const OSM_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_ATTRIBUTION = "&copy; <a href='https://www.openstreetmap.org/copyright'>OpenStreetMap</a> contributors";
const MIN_MARKER_ZOOM = 13; // Matching mobile app zoom-gate

export default function OsmMapWeb({
  reports,
  center = [16.5062, 80.648], // Default to Amaravati / AP
  zoom = 12,
  onBoundsChange,
  height = "100%",
}: OsmMapWebProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);

  // Initialize Map
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      zoomControl: true,
      minZoom: 3,
      maxZoom: 19,
    }).setView(center, zoom);

    L.tileLayer(OSM_TILE_URL, {
      attribution: OSM_ATTRIBUTION,
      maxZoom: 19,
    }).addTo(map);

    const markerLayer = L.layerGroup();
    markerLayerRef.current = markerLayer;
    mapInstanceRef.current = map;

    // Fix container size on render
    const sizeTimer = setTimeout(() => {
      if (mapInstanceRef.current) {
        try {
          map.invalidateSize();
        } catch {
          // Ignored
        }
      }
    }, 200);

    // Zoom-gate visibility: pins only show when zoomed in >= 13
    function syncMarkerVisibility() {
      const currentZoom = map.getZoom();
      if (currentZoom >= MIN_MARKER_ZOOM) {
        if (!map.hasLayer(markerLayer)) {
          map.addLayer(markerLayer);
        }
      } else {
        if (map.hasLayer(markerLayer)) {
          map.removeLayer(markerLayer);
        }
      }
    }

    let moveTimer: any = null;
    map.on("moveend", () => {
      syncMarkerVisibility();
      if (onBoundsChange) {
        if (moveTimer) clearTimeout(moveTimer);
        moveTimer = setTimeout(() => {
          if (!mapInstanceRef.current || (map as any)._destroyed) return;
          try {
            const b = map.getBounds();
            onBoundsChange({
              north: b.getNorth(),
              south: b.getSouth(),
              east: b.getEast(),
              west: b.getWest(),
            });
          } catch {
            // Leaflet unmounted safely
          }
        }, 350);
      }
    });

    syncMarkerVisibility();

    // Trigger initial bounds load safely
    try {
      const b = map.getBounds();
      if (onBoundsChange) {
        onBoundsChange({
          north: b.getNorth(),
          south: b.getSouth(),
          east: b.getEast(),
          west: b.getWest(),
        });
      }
    } catch {
      // Ignored
    }

    return () => {
      clearTimeout(sizeTimer);
      if (moveTimer) clearTimeout(moveTimer);
      mapInstanceRef.current = null;
      try {
        map.remove();
      } catch {
        // Safe disposal
      }
    };
  }, []);

  // Center update if center changes
  useEffect(() => {
    if (mapInstanceRef.current && center) {
      mapInstanceRef.current.setView(center, zoom);
      const t = setTimeout(() => {
        if (mapInstanceRef.current) {
          try {
            mapInstanceRef.current.invalidateSize();
          } catch {
            // Ignored
          }
        }
      }, 150);
      return () => clearTimeout(t);
    }
  }, [center[0], center[1], zoom]);

  // Sync Markers
  useEffect(() => {
    const map = mapInstanceRef.current;
    const layer = markerLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    reports.forEach((report) => {
      const lat = Number(report.latitude);
      const lon = Number(report.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;

      // Color palette 1:1 with Mobile App
      const color =
        report.status === "fixed"
          ? "#22c55e"
          : report.condition === "crack"
          ? "#f97316"
          : report.condition === "unpaved_or_heavy_damage"
          ? "#a855f7"
          : "#ef4444";

      const icon = L.divIcon({
        className: "",
        html: `<div style="width:16px;height:16px;border-radius:50%;background:${color};border:2.5px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,0.45)"></div>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      });

      const dateStr = report.created_at ? new Date(report.created_at).toLocaleDateString() : "Recent";
      const popupHtml = `
        <div style="font-family:sans-serif;font-size:12px;line-height:1.4;min-width:140px;color:#0f172a;">
          <strong style="text-transform:capitalize;color:#0f172a;">${report.condition || "Road Defect"}</strong><br/>
          <span>Status: <b style="color:${color};text-transform:uppercase;">${report.status}</b></span><br/>
          ${report.severity_score ? `<span>Severity: <b>${report.severity_score}/100</b></span><br/>` : ""}
          <span style="color:#64748b;font-size:11px;">Updated: ${dateStr}</span>
        </div>
      `;

      const marker = L.marker([lat, lon], { icon }).bindPopup(popupHtml);
      layer.addLayer(marker);
    });
  }, [reports]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%", minHeight: "450px" }}>
      <div ref={mapContainerRef} style={{ width: "100%", height: "100%", minHeight: "450px" }} />
    </div>
  );
}
