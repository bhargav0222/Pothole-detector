import { Router, Request, Response } from "express";
import prisma from "../config/database";
import logger from "../config/logger";

const router = Router();
const NOMINATIM_URL = process.env.NOMINATIM_URL || "https://nominatim.openstreetmap.org";
const MAP_TILE_URL_TEMPLATE = process.env.MAP_TILE_URL_TEMPLATE || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const NOMINATIM_USER_AGENT = process.env.NOMINATIM_USER_AGENT || "PotholeReporter/1.0 (maps@example.invalid)";
const SEARCH_CACHE_TTL_MS = 60 * 60 * 1000;
const SEARCH_MIN_INTERVAL_MS = 1100;

interface NominatimPlace {
  osm_type: string;
  osm_id: number;
  display_name: string;
  lat: string;
  lon: string;
  boundingbox: [string, string, string, string];
  geojson?: GeoJSON.GeoJsonObject;
}

type AdministrativeLevel = "district" | "mandal" | "locality";

interface DirectoryAreaRow {
  id: string;
  name: string;
  level: string;
  state_name: string | null;
  district_name: string | null;
  subdistrict_name: string | null;
  latitude: number | null;
  longitude: number | null;
}

const placeCache = new Map<string, { expiresAt: number; value: NominatimPlace[] }>();
let lastLookupAt = 0;

function readNumber(value: unknown, minimum: number, maximum: number): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= minimum && parsed <= maximum ? parsed : null;
}

function toArea(place: NominatimPlace, areaType: string) {
  const [south, north, west, east] = place.boundingbox.map(Number);
  return {
    id: `${place.osm_type}-${place.osm_id}`,
    name: place.display_name.split(",")[0],
    displayName: place.display_name,
    type: areaType,
    center: { latitude: Number(place.lat), longitude: Number(place.lon) },
    bounds: { south, west, north, east },
    boundary: place.geojson || null,
  };
}

function toOption(place: NominatimPlace, type: string) {
  return {
    id: `${place.osm_type}-${place.osm_id}`,
    name: place.display_name.split(",")[0],
    detail: place.display_name,
    type,
    latitude: Number(place.lat),
    longitude: Number(place.lon),
  };
}

async function searchNominatim(query: string): Promise<NominatimPlace[]> {
  const cached = placeCache.get(query);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const waitMs = Math.max(0, SEARCH_MIN_INTERVAL_MS - (Date.now() - lastLookupAt));
  if (waitMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }

  lastLookupAt = Date.now();
  const url = new URL("/search", NOMINATIM_URL);
  url.search = new URLSearchParams({
    format: "jsonv2",
    addressdetails: "1",
    polygon_geojson: "1",
    countrycodes: "in",
    limit: "5",
    q: query,
  }).toString();

  const response = await fetch(url, {
    headers: { "User-Agent": NOMINATIM_USER_AGENT, Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`Place search failed with ${response.status}`);
  }

  const places = await response.json() as NominatimPlace[];
  placeCache.set(query, { value: places, expiresAt: Date.now() + SEARCH_CACHE_TTL_MS });
  return places;
}

async function searchDirectory(input: {
  level: AdministrativeLevel;
  state: string;
  district: string;
  mandal: string;
  query: string;
}): Promise<DirectoryAreaRow[]> {
  const levels = input.level === "district"
    ? ["district"]
    : input.level === "mandal"
      ? ["subdistrict", "mandal", "block"]
      : ["village", "city", "municipality", "panchayat", "region"];
  const match = input.query.toLocaleLowerCase();
  return prisma.$queryRawUnsafe<DirectoryAreaRow[]>(
    `SELECT id, name, level, state_name, district_name, subdistrict_name, latitude, longitude
     FROM administrative_areas
     WHERE level = ANY($1::text[])
       AND LOWER(COALESCE(state_name, '')) = LOWER($2)
       AND ($3 = '' OR LOWER(COALESCE(district_name, '')) = LOWER($3))
       AND ($4 = '' OR LOWER(COALESCE(subdistrict_name, '')) = LOWER($4))
       AND ($5 = '' OR normalized_name LIKE $5 || '%')
     ORDER BY name ASC
     LIMIT 30`,
    levels,
    input.state,
    input.level === "district" ? "" : input.district,
    input.level === "locality" ? input.mandal : "",
    match,
  );
}

function directoryOption(row: DirectoryAreaRow) {
  const detail = [row.subdistrict_name, row.district_name, row.state_name].filter(Boolean).join(", ");
  return {
    id: row.id,
    name: row.name,
    detail: detail || row.name,
    type: row.level,
    latitude: Number(row.latitude || 0),
    longitude: Number(row.longitude || 0),
  };
}

router.get("/config", (_req: Request, res: Response) => {
  res.json({
    tileUrlTemplate: MAP_TILE_URL_TEMPLATE,
    attribution: process.env.MAP_ATTRIBUTION || "(c) OpenStreetMap contributors (c) CARTO",
    minZoom: 7,
    maxZoom: 19,
  });
});

router.get("/areas/search", async (req: Request, res: Response) => {
  const state = String(req.query.state || "").trim();
  const district = String(req.query.district || "").trim();
  const mandal = String(req.query.mandal || "").trim();
  const locality = String(req.query.locality || "").trim();
  const type = String(req.query.type || "municipality").trim();
  const query = [locality, mandal, district, state, "India"].filter(Boolean).join(", ");

  if (!state || (!district && !locality)) {
    return res.status(400).json({ error: "State and District or locality are required" });
  }

  try {
    const places = await searchNominatim(query);
    res.json({ areas: places.map((place) => toArea(place, type)) });
  } catch (err) {
    logger.error({ err, query }, "Map area search failed");
    res.status(502).json({ error: "Map area search is unavailable" });
  }
});

router.get("/areas/options", async (req: Request, res: Response) => {
  const level = String(req.query.level || "").trim() as AdministrativeLevel;
  const state = String(req.query.state || "").trim();
  const district = String(req.query.district || "").trim();
  const mandal = String(req.query.mandal || "").trim();
  const query = String(req.query.query || "").trim();

  if (!(["district", "mandal", "locality"] as AdministrativeLevel[]).includes(level)) {
    return res.status(400).json({ error: "A valid administrative level is required" });
  }
  if (!state) {
    return res.status(400).json({ error: "State is required" });
  }
  if ((level === "mandal" || level === "locality") && !district) {
    return res.status(400).json({ error: "District is required before selecting a mandal" });
  }
  if (level === "locality" && !mandal) {
    return res.status(400).json({ error: "Mandal is required before selecting an area" });
  }

  try {
    const directoryMatches = await searchDirectory({ level, state, district, mandal, query });
    if (directoryMatches.length || query.length < 2) {
      return res.json({ options: directoryMatches.map(directoryOption), source: "directory" });
    }
  } catch (err) {
    // Local development may start before the first LGD migration/import has been applied.
    logger.warn({ err }, "Administrative directory is not ready; using development place lookup");
  }

  const context = [mandal, district, state, "India"].filter(Boolean);
  const searchTerm = level === "district" ? `${query} district` : query;
  const searchQuery = [searchTerm, ...context].join(", ");
  try {
    const places = await searchNominatim(searchQuery);
    const unique = new Map<string, ReturnType<typeof toOption>>();
    for (const place of places) {
      const option = toOption(place, level);
      unique.set(option.id, option);
    }
    res.json({ options: Array.from(unique.values()), source: "development-place-lookup" });
  } catch (err) {
    logger.error({ err, searchQuery, level }, "Administrative area options unavailable");
    res.status(502).json({ error: "Area suggestions are unavailable" });
  }
});

router.get("/areas/current", async (req: Request, res: Response) => {
  const latitude = readNumber(req.query.latitude, -90, 90);
  const longitude = readNumber(req.query.longitude, -180, 180);
  if (latitude === null || longitude === null) {
    return res.status(400).json({ error: "Valid latitude and longitude are required" });
  }

  // A ~28 km (55 km box) fallback covers the broader city/mandal/district area.
  const fallback = {
    id: "current-location",
    name: "Current location",
    displayName: "Current location",
    type: "nearby",
    center: { latitude, longitude },
    bounds: {
      south: latitude - 0.25,
      north: latitude + 0.25,
      west: longitude - 0.25,
      east: longitude + 0.25,
    },
    boundary: null,
  };

  res.json({ area: fallback });
});

router.get("/reports", async (req: Request, res: Response) => {
  const south = readNumber(req.query.south, -90, 90);
  const west = readNumber(req.query.west, -180, 180);
  const north = readNumber(req.query.north, -90, 90);
  const east = readNumber(req.query.east, -180, 180);
  if (south === null || west === null || north === null || east === null || south >= north || west >= east) {
    return res.status(400).json({ error: "Valid map bounds are required" });
  }

  try {
    const reports = await prisma.$queryRawUnsafe<Array<{
      id: string;
      latitude: number;
      longitude: number;
      status: string;
      created_at: Date;
      condition: string;
      severity_score: number | null;
      pothole_count: number;
      confidence: number | null;
      evidence_count: number;
    }>>(
      `SELECT id, ST_Y(location::geometry) AS latitude, ST_X(location::geometry) AS longitude,
              status, last_detected_at AS created_at, condition, severity_score,
              pothole_count, confidence, evidence_count,
              (SELECT p.image_s3_key FROM potholes p WHERE p.canonical_issue_id = road_issues.id ORDER BY p.created_at DESC LIMIT 1) AS image_s3_key
       FROM road_issues
       WHERE status <> 'dismissed'
         AND ST_Intersects(location::geometry, ST_MakeEnvelope($1, $2, $3, $4, 4326))
       ORDER BY last_detected_at DESC
       LIMIT 3000`,
      west,
      south,
      east,
      north
    );
    const tender = await prisma.$queryRawUnsafe<Array<{ generated_at: Date | null }>>(
      "SELECT MAX(generated_at) AS generated_at FROM tenders"
    );
    res.json({ reports, lastTenderedAt: tender[0]?.generated_at || null });
  } catch (err) {
    logger.error({ err }, "Map report query failed");
    res.status(500).json({ error: "Could not load public reports" });
  }
});

export default router;
