# Pothole Reporter

An end-to-end civic road-damage reporting, AI verification, geospatial deduplication, and contractor tendering platform built for Andhra Pradesh road governance.

## Architecture & Repository Layout

- **`mobile/`**: Expo SDK 54 / React Native (`0.81`) citizen mobile app with single-photo and 10 Hz IMU-synchronized road-video capture, mock-GPS filtering, offline FIFO retry queue, and OpenStreetMap/Leaflet map view.
- **`backend/`**: Node.js + Express + TypeScript REST API (`/api/v1`) with Prisma + PostgreSQL/PostGIS (`EPSG:4326` spatial indexing, 15m geodesic deduplication), single-device JWT session rotation, RBAC (`public`, Mandal/District/State admin scopes), and tender dispatch.
- **`backend/aws-ai-yolov12n/` & `backend/ai_server/`**: Private FastAPI + Ultralytics **YOLOv12n** inference microservice for 3-class pavement damage detection (`pothole`, `crack`, `unpaved_or_heavy_damage`) and **SuperPoint + LightGlue** visual duplicate matching.
- **`backend/ai/` & `dataset_tools/`**: YOLOv12n training, ONNX export, label preparation, and evaluation scripts (trained checkpoint: `road_condition_yolov12n.pt`, 5.26 MB).
- **`frontend/`**: Next.js 14 public citizen portal, interactive Andhra Pradesh map, and jurisdictional admin console (deployed via Vercel).
- **`tender-website/`**: Next.js 14 contractor e-procurement portal for inspecting verified defect packages and submitting repair bids.
- **`ARCHITECTURE_MANUAL.md` & `KT/`**: System architecture documentation, database migrations, and knowledge-transfer records.

## Live Deployments

- **Citizen Map & Admin Portal:** https://pothole-reporter-blue.vercel.app/
- **Contractor Tendering Portal:** https://pothole-reporter-nktp.vercel.app/

## Tech Stack

- **Backend:** Express + TypeScript + Prisma + PostgreSQL (PostGIS)
- **AI Service:** Python + FastAPI + Ultralytics YOLOv12n + SuperPoint / LightGlue
- **Web Portals:** Next.js 14 + TypeScript + Tailwind CSS + Leaflet
- **Mobile:** Expo 54 + React Native + TypeScript + Leaflet WebView
- **Storage & Infra:** AWS EC2, RDS (PostGIS), S3 presigned URLs (with local disk fallback), Vercel
- **Auth & Security:** Dual-token JWT (`session_version` revocation), bcrypt (cost 10), Zod validation, Helmet, express-rate-limit

## Prerequisites

- Node.js 20+ / 22+ and npm
- Python 3.11+ (for AI inference service)
- PostgreSQL with the `postgis` extension enabled (`CREATE EXTENSION IF NOT EXISTS postgis;`)

## Local Setup

### 1. Database (PostgreSQL + PostGIS)

1. Provision a PostgreSQL database (AWS RDS, Supabase, or local Postgres).
2. Enable PostGIS in SQL:
   ```sql
   CREATE EXTENSION IF NOT EXISTS postgis;
   ```

### 2. Backend

```bash
cd backend
cp .env.example .env
npm install
npx prisma migrate deploy
npm run dev
```

Edit `backend/.env` before starting:
- Set `DATABASE_URL` to your PostgreSQL connection string.
- Generate unique values for `JWT_SECRET`, `JWT_REFRESH_SECRET`, and `JWT_RESET_SECRET`.
- Configure AWS S3, SES, `AI_SERVICE_URL`, and `TENDER_API_KEY` as needed.

The backend starts on `http://localhost:4000`.

### 3. Frontend

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

The frontend starts on `http://localhost:3000`.

### 4. Mobile

```bash
cd mobile
cp .env.example .env
npm install
npx expo start
```

For a physical device, set `EXPO_PUBLIC_API_URL` to a reachable backend URL instead of `localhost`.

## Deployment Architecture

The project is deployed across three coordinated runtimes:

### Backend API & PostGIS Database (AWS EC2 + PostgreSQL/PostGIS)

- Root directory: `backend`
- Build command: `npm ci && npx prisma generate && npm run build`
- Start command: `npx prisma migrate deploy && npm start` (managed via PM2)
- Required environment variables: `DATABASE_URL`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, and `JWT_RESET_SECRET`. Optional cloud variables: `AI_SERVICE_URL`, `AI_SERVER_API_KEY`, `TENDER_API_KEY`, `S3_BUCKET_NAME`, and `SES_FROM_EMAIL`.

### Citizen & Admin Web Portal (`frontend/` on Vercel)

- Root directory: `frontend` (configured via root `vercel.json`)
- Build command: `npm ci && npm run build`
- Start command: `npm start`
- Proxies `/api/v1/*`, `/uploads/*`, and `/api/health` to the backend via `next.config.js` rewrites.

### Contractor Tendering Portal (`tender-website/` on Vercel)

- Root directory: `tender-website`
- Build command: `npm ci && npm run build`
- Required environment variables: `BACKEND_URL`, `TENDER_API_KEY` (server-side only).

### Mobile Client (`mobile/` via Expo / EAS)

- Use Expo / EAS (`mobile/eas.json`) or Gradle (`mobile/android`) to build Android APKs, configuring `EXPO_PUBLIC_API_URL`.

## Environment Variables

### Backend (`backend/.env`)

| Variable | Description |
|---|---|
| `DATABASE_URL` | Supabase PostgreSQL connection string |
| `JWT_SECRET` | Secret for signing access tokens |
| `JWT_REFRESH_SECRET` | Secret for signing refresh tokens |
| `JWT_RESET_SECRET` | Secret used to hash password reset tokens |
| `AWS_REGION` | Optional AWS region for S3 and SES |
| `AWS_ACCESS_KEY_ID` | Optional AWS access key |
| `AWS_SECRET_ACCESS_KEY` | Optional AWS secret key |
| `S3_BUCKET_NAME` | Optional S3 bucket for cloud image uploads |
| `ML_WEBHOOK_SECRET` | Optional secret for the external ML webhook |
| `FRONTEND_URL` | Frontend origin for CORS and reset links |
| `PORT` | Backend port, default `4000` |
| `SES_FROM_EMAIL` | Email sender address for password resets |

### Frontend (`frontend/.env.local`)

| Variable | Description |
|---|---|
| `NEXT_PUBLIC_API_URL` | Backend API base URL, for example `http://localhost:4000/api/v1` |

### Mobile (`mobile/.env`)

| Variable | Description |
|---|---|
| `EXPO_PUBLIC_API_URL` | Backend API base URL reachable from the mobile device |

## API

The backend serves a REST API at `/api/v1/`.

- `POST /api/v1/auth/register` - Register a new user
- `POST /api/v1/auth/login` - Login with mobile number or email
- `POST /api/v1/auth/refresh` - Refresh access token
- `POST /api/v1/auth/logout` - Logout
- `GET /api/v1/auth/me` - Read the signed-in citizen profile
- `PATCH /api/v1/auth/me` - Edit profile details
- `POST /api/v1/auth/change-password` - Change the current password
- `POST /api/v1/auth/forgot-password` - Request a one-time password reset link
- `POST /api/v1/auth/reset-password` - Reset password with a valid one-time token
- `GET /api/v1/reports` - List pothole reports
- `POST /api/v1/reports` - Submit a pothole report
- `GET /api/health` - Health check

## Verification

```bash
# Backend type-check & unit tests
cd backend && npx tsc --noEmit && npx vitest run

# Frontend & Tender Portal type-check / production build
cd frontend && npx tsc --noEmit && npm run build
cd tender-website && npx tsc --noEmit && npm run build

# Mobile type-check
cd mobile && npx tsc --noEmit

# AI server helper tests
cd backend/ai_server && python -m pytest
```
