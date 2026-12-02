import React, { memo, useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { dark } from '../constants/theme';
import { MapArea, MapBounds, MapConfig, PublicPotholeReport } from '../lib/mapApi';

interface OsmMapProps {
  area: MapArea;
  config: MapConfig;
  reports: PublicPotholeReport[];
  showCurrentLocation: boolean;
  userLocation?: { latitude: number; longitude: number } | null;
  fitPotholes?: boolean;
  onBoundsChange?: (bounds: MapBounds) => void;
}

function buildMapHtml(config: MapConfig) {
  const mapConfig = JSON.stringify(config).replace(/</g, '\\u003c');

  return `<!doctype html>
<html><head>
  <meta name="viewport" content="initial-scale=1, maximum-scale=1, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.css" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.Default.css" />
  <style>
    html,body,#map{margin:0;width:100%;height:100%;background:#161A1D}
    .leaflet-control-attribution{font-size:9px}
    .marker-cluster-small { background-color: rgba(245, 158, 11, 0.4); }
    .marker-cluster-small div { background-color: rgba(217, 119, 6, 0.95); color: #fff; font-weight: bold; border-radius: 50%; }
    .marker-cluster-medium { background-color: rgba(249, 115, 22, 0.4); }
    .marker-cluster-medium div { background-color: rgba(234, 88, 12, 0.95); color: #fff; font-weight: bold; border-radius: 50%; }
    .marker-cluster-large { background-color: rgba(239, 68, 68, 0.4); }
    .marker-cluster-large div { background-color: rgba(220, 38, 38, 0.95); color: #fff; font-weight: bold; border-radius: 50%; }
  </style>
</head><body><div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script src="https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js"></script>
<script>
  const config = ${mapConfig};
  const map = L.map('map', {
    zoomControl: false,
    attributionControl: true,
    minZoom: 3,
    maxZoom: config.maxZoom
  });
  map.setView([16.45, 80.50], 11);
  L.control.zoom({position:'bottomleft'}).addTo(map);
  L.tileLayer(config.tileUrlTemplate, { maxZoom:config.maxZoom, attribution:config.attribution }).addTo(map);

  const boundaryLayer = L.layerGroup().addTo(map);
  const locationLayer = L.layerGroup().addTo(map);
  const clusterGroup = L.markerClusterGroup({
    showCoverageOnHover: false,
    maxClusterRadius: 50,
    spiderfyOnMaxZoom: true,
    disableClusteringAtZoom: 17,
  });

  // Zoom-dependent visibility: only display pothole markers when zoomed into street/neighborhood level (>= 13)
  const MIN_MARKER_ZOOM = 13;
  function syncMarkerVisibility() {
    const currentZoom = map.getZoom();
    if (currentZoom >= MIN_MARKER_ZOOM) {
      if (!map.hasLayer(clusterGroup)) {
        map.addLayer(clusterGroup);
      }
    } else {
      if (map.hasLayer(clusterGroup)) {
        map.removeLayer(clusterGroup);
      }
    }
  }

  map.on('zoomend', syncMarkerVisibility);

  let currentAreaId = null;
  let moveTimer = null;

  map.on('moveend', function() {
    syncMarkerVisibility();
    if (moveTimer) clearTimeout(moveTimer);
    moveTimer = setTimeout(function() {
      const b = map.getBounds();
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({
          type: 'bounds_change',
          bounds: {
            south: b.getSouth(),
            west: b.getWest(),
            north: b.getNorth(),
            east: b.getEast()
          }
        }));
      }
    }, 450);
  });

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function(character) {
      return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[character];
    });
  }

  function updateMap(payload) {
    if (payload.area && payload.area.id !== currentAreaId) {
      currentAreaId = payload.area.id;
      const b = payload.area.bounds;
      const selectedBounds = L.latLngBounds([[b.south, b.west], [b.north, b.east]]);
      map.fitBounds(selectedBounds, { padding: [20, 20], maxZoom: 15, animate: true });
    } else if (payload.fitPotholes) {
      const lats = (payload.reports || []).map(r => Number(r.latitude)).filter(Number.isFinite);
      const lons = (payload.reports || []).map(r => Number(r.longitude)).filter(Number.isFinite);
      if (lats.length > 0) {
        const minLat = Math.min(...lats);
        const maxLat = Math.max(...lats);
        const minLon = Math.min(...lons);
        const maxLon = Math.max(...lons);
        const padLat = Math.max(0.015, (maxLat - minLat) * 0.2);
        const padLon = Math.max(0.015, (maxLon - minLon) * 0.2);
        map.fitBounds([[minLat - padLat, minLon - padLon], [maxLat + padLat, maxLon + padLon]], {
          padding: [24, 24],
          maxZoom: 15,
          animate: true
        });
      }
    }

    boundaryLayer.clearLayers();
    if (payload.area && payload.area.boundary) {
      boundaryLayer.addLayer(L.geoJSON(payload.area.boundary, {style:{color:'#e87824',weight:2,fillOpacity:0.04}}));
    }

    locationLayer.clearLayers();
    if (payload.userLocation) {
      locationLayer.addLayer(L.circleMarker([payload.userLocation.latitude, payload.userLocation.longitude], {radius:8,color:'#fff',weight:2,fillColor:'#2563eb',fillOpacity:1}).bindPopup('Your device location'));
    } else if (payload.showCurrentLocation && payload.area && payload.area.center) {
      locationLayer.addLayer(L.circleMarker([payload.area.center.latitude, payload.area.center.longitude], {radius:8,color:'#fff',weight:2,fillColor:'#2563eb',fillOpacity:1}).bindPopup('Current location'));
    }

    clusterGroup.clearLayers();
    const markers = [];
    (payload.reports || []).forEach((report) => {
      const latitude = Number(report.latitude);
      const longitude = Number(report.longitude);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
      const color = report.status === 'fixed' ? '#22c55e' : report.condition === 'crack' ? '#f97316' : report.condition === 'unpaved_or_heavy_damage' ? '#a855f7' : '#ef4444';
      const icon = L.divIcon({className:'',html:'<div style="width:18px;height:18px;border-radius:50%;background:'+color+';border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.45)"></div>',iconSize:[18,18],iconAnchor:[9,9]});
      const reportedAt = new Date(report.created_at);
      const reportedDate = Number.isNaN(reportedAt.getTime()) ? 'Unknown' : reportedAt.toLocaleDateString();
      const label = report.condition ? String(report.condition).replace(/_/g, ' ') : report.status;
      const severity = Number(report.severity_score);
      const score = Number.isFinite(severity) ? '<br>Severity: '+escapeHtml(severity.toFixed(0))+'/100' : '';
      const count = Number(report.pothole_count);
      const potholes = Number.isFinite(count) ? '<br>Defects: '+escapeHtml(count) : '';
      const evidence = Number(report.evidence_count);
      const alreadyTagged = evidence > 1 ? '<br><span style="color:#2563eb;font-weight:bold">&#10003; Already detected ('+escapeHtml(evidence)+' reports)</span>' : '';
      const m = L.marker([latitude,longitude], {icon}).bindPopup('<strong>'+escapeHtml(label)+'</strong>'+score+potholes+alreadyTagged+'<br>Updated: '+escapeHtml(reportedDate));
      markers.push(m);
    });
    clusterGroup.addLayers(markers);
    syncMarkerVisibility();
  }

  function receive(event) {
    try {
      updateMap(JSON.parse(event.data));
    } catch (_) {}
  }
  window.addEventListener('message', receive);
  document.addEventListener('message', receive);
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage('ready');
</script></body></html>`;
}

export const OsmMap = memo(function OsmMap({ area, config, reports, showCurrentLocation, userLocation, fitPotholes, onBoundsChange }: OsmMapProps) {
  const webViewRef = useRef<WebView>(null);
  const html = useMemo(() => buildMapHtml(config), [config]);
  const source = useMemo(() => ({ html }), [html]);
  const mapPayload = useMemo(
    () => JSON.stringify({ area, reports, showCurrentLocation, userLocation, fitPotholes }).replace(/</g, '\\u003c'),
    [area, reports, showCurrentLocation, userLocation, fitPotholes]
  );
  const updateMap = () => webViewRef.current?.postMessage(mapPayload);

  useEffect(() => {
    updateMap();
  }, [mapPayload]);

  const handleMessage = (event: { nativeEvent: { data: string } }) => {
    const rawData = event.nativeEvent.data;
    if (rawData === 'ready') {
      updateMap();
      return;
    }
    try {
      const parsed = JSON.parse(rawData);
      if (parsed.type === 'bounds_change' && onBoundsChange) {
        onBoundsChange(parsed.bounds);
      }
    } catch {
      updateMap();
    }
  };

  return (
    <View style={styles.container}>
      <WebView
        ref={webViewRef}
        originWhitelist={['*']}
        source={source}
        javaScriptEnabled
        domStorageEnabled
        onMessage={handleMessage}
        style={styles.webView}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1, overflow: 'hidden', backgroundColor: dark.surface },
  webView: { flex: 1, backgroundColor: dark.surface },
});
