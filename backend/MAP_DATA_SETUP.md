# Server map and location data

The mobile app must not bundle nationwide city, mandal, or village data. The server owns the current directory, boundaries, tiles, and public reports. A map refresh therefore reflects a server update immediately.

## Map tiles

Set `MAP_TILE_URL_TEMPLATE` to a low-detail roads-and-place-names tile service. The recommended production setup is a managed provider or self-hosted TileServer GL/MapLibre style that renders roads, locality names, and administrative boundaries only. Do not use satellite imagery or preload tiles.

## Administrative directory

Use the Ministry of Panchayati Raj Local Government Directory (LGD) for State, District, Block/Mandal, Gram Panchayat, and Village names and identifiers. Import it into PostgreSQL on the server, then expose filtered endpoints for the selected parent area only.

LGD is the authoritative naming source; geographic boundaries should be stored as PostGIS polygons from a licensed boundary dataset. Do not rely on a nationwide mobile download. The LGD catalog is updated by the Ministry and provides state-level/full-entity downloads.

## Required client API

- `GET /api/v1/map/config` returns the current tile URL template and zoom limits.
- `GET /api/v1/map/areas/current?latitude=&longitude=` returns the current municipality/panchayat boundary, or a 1 km fallback.
- `GET /api/v1/map/areas/search?state=&district=&locality=&type=city|village|mandal|municipality|panchayat` returns a boundary and centre.
- `GET /api/v1/map/reports?south=&west=&north=&east=` returns public reports inside the selected boundary.

The first implementation in `src/routes/map.ts` uses a server-side, rate-limited place lookup for development. Replace it with the imported LGD/PostGIS directory before public launch.

## National directory import

Run the database migration, then import the current LGD CSV exports:

```powershell
cd backend
npx prisma migrate deploy
$env:LGD_STATE_FILTER = "Andhra Pradesh"
npm run import:lgd -- path\to\LGD_States.csv path\to\LGD_Districts.csv path\to\LGD_Subdistricts.csv path\to\LGD_Villages.csv
```

The app queries this table in a hierarchy: State -> District -> Sub-district/Mandal -> Village or city. It returns only up to 30 matching records for the selected parent; nationwide village data is never bundled inside the APK.

For the first release, keep `LGD_STATE_FILTER=Andhra Pradesh`. The importer will skip every other state. Remove the filter only when expanding the directory beyond Andhra Pradesh.

For the current data source, use the Ministry of Panchayati Raj's LGD monthly exports for names and codes. A compatible geometry source is Bharat Atlas's current LGD-derived state, district, sub-district and village layers. Import boundaries separately into PostGIS when they are needed to lock the map to the exact selected area. Do not commit the downloaded data files to this repository.

For offline use, cache only a user's selected state/district/mandal and its recently searched villages. A full India village directory contains hundreds of thousands of names and would make updates and APK size impractical.
