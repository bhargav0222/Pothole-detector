# Pothole Reporter Architecture Manual

This manual explains what is used in the application, what each layer does, how the code is organized, and how the pieces are connected.

## 1. Application Summary

Pothole Reporter is a full-stack application for reporting potholes with photos and locations. It has three main parts:

- Backend API: handles authentication, uploads, report storage, admin access, AI validation, and tenders.
- Web frontend: lets public users log in, submit reports, view their reports, and lets admins view map clusters, reports, and tenders.
- Mobile app: currently opens directly to an on-device AI pothole detector using a bundled ONNX model.

The main idea is:

1. A user logs in or registers.
2. The user uploads a pothole image and shares GPS coordinates.
3. The backend stores the report in PostgreSQL/PostGIS.
4. The backend can validate locally uploaded images with an AI model.
5. Admin users can inspect reports, map clusters, and tenders.

## 2. Top-Level Folder Structure

```text
pothole-reporter-main/
  backend/       Express API, Prisma schema, AI scripts, upload storage
  frontend/      Next.js web application
  mobile/        Expo React Native mobile application
  README.md      Setup, deployment, and environment overview
```

## 3. Technology Stack

### Backend

Location: `backend/`

Used technologies:

- Node.js with TypeScript
- Express for REST API routes
- Prisma for database access
- PostgreSQL with PostGIS for geographic pothole locations
- JWT for authentication
- bcryptjs for password hashing
- cookie-parser for browser auth cookies
- Zod for request validation
- express-rate-limit for limiting login/upload/refresh attempts
- AWS SDK for S3 upload/download URLs
- multer for local file uploads
- Python AI scripts for backend pothole detection
- Vitest for tests

### Web Frontend

Location: `frontend/`

Used technologies:

- Next.js 14
- React
- TypeScript
- Tailwind CSS
- shadcn-style UI components
- Zustand for local app state
- Leaflet and React Leaflet for maps
- lucide-react for icons
- motion for animations

### Mobile App

Location: `mobile/`

Used technologies:

- Expo
- React Native
- TypeScript
- React Navigation
- Zustand for app state
- Expo SecureStore for token/theme storage
- Expo Image Picker for camera/gallery access
- Expo Image Manipulator for resizing images
- onnxruntime-react-native for on-device AI inference
- Bundled ONNX pothole model

### Database

The database is PostgreSQL with PostGIS enabled. PostGIS is used because each pothole has a geographic point.

Database definition:

```text
backend/prisma/schema.prisma
```

Main tables:

- `users`
- `password_reset_tokens`
- `potholes`
- `tenders`

## 4. Backend Architecture

The backend entry point is:

```text
backend/src/index.ts
```

This file:

- Loads environment variables.
- Checks required environment variables.
- Creates the Express app.
- Adds security middleware.
- Adds CORS.
- Creates the local upload folder if needed.
- Serves local uploaded files through `/api/v1/files`.
- Adds JSON parsing and cookie parsing.
- Logs requests.
- Mounts all API routes.
- Adds health check and error handling.
- Starts the server.

### Backend Layer Breakdown

```text
backend/src/
  config/        Database and logger setup
  middleware/    Auth, admin access, validation, rate limits
  routes/        HTTP API endpoints
  services/      Business logic and external integrations
  types/         Shared TypeScript request/auth types
  __tests__/     Backend tests
```

### Backend Request Flow

Most backend requests follow this pattern:

```text
Client request
  -> Express route
  -> Middleware
      -> authentication
      -> role check if admin route
      -> rate limit if sensitive route
      -> Zod validation
  -> Service or Prisma query
  -> Database / S3 / AI script
  -> JSON response
```

## 5. Backend Routes

All main backend routes are mounted under:

```text
/api/v1
```

### Auth Routes

File:

```text
backend/src/routes/auth.ts
```

Mounted at:

```text
/api/v1/auth
```

Endpoints:

- `POST /register`
- `POST /login`
- `POST /refresh`
- `POST /logout`
- `GET /me`
- `POST /forgot-password`
- `POST /reset-password`

What it does:

- Registers users.
- Logs users in.
- Issues access and refresh tokens.
- Refreshes expired access tokens.
- Logs users out by clearing refresh tokens.
- Returns current logged-in user.
- Supports password reset links.

Important connection:

- Web clients use HTTP-only cookies for tokens.
- Mobile clients send `X-Client-Platform: mobile`, receive the refresh token in JSON, and store tokens in SecureStore.

### Upload Routes

Files:

```text
backend/src/routes/uploads.ts
backend/src/routes/localUploads.ts
```

Mounted at:

```text
/api/v1/uploads
```

Endpoints:

- `POST /presigned-url`
- `POST /local`

What they do:

- `/presigned-url` creates an AWS S3 upload URL.
- `/local` stores an image in the backend `uploads/` folder using multer.

The frontend first tries S3. If S3 upload fails, it falls back to local upload.

### Report Routes

File:

```text
backend/src/routes/reports.ts
```

Mounted at:

```text
/api/v1/reports
```

Endpoints:

- `POST /`
- `GET /`

What they do:

- `POST /` creates a pothole report with image key, latitude, longitude, and notes.
- `GET /` returns reports created by the logged-in user.

Important database detail:

The location is stored as a PostGIS point:

```text
ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)
```

The application reads it back with:

```text
ST_X(location::geometry) as longitude
ST_Y(location::geometry) as latitude
```

### Admin Routes

File:

```text
backend/src/routes/admin.ts
```

Mounted at:

```text
/api/v1/admin
```

All admin routes require:

1. Valid login token.
2. User role equal to `admin`.

Endpoints:

- `GET /reports`
- `PATCH /reports/:id`
- `GET /map-clusters`
- `GET /tenders`
- `PATCH /tenders/:id`

What they do:

- Show all reports to admins.
- Filter reports by status.
- Generate temporary image download URLs for S3 images.
- Return verified pothole map data.
- Return block density data.
- Return tender data.
- Update report and tender status.

### Webhook Routes

File:

```text
backend/src/routes/webhooks.ts
```

Mounted at:

```text
/api/v1/webhooks
```

Endpoint:

- `POST /ml-validation`

What it does:

- Receives an external ML validation result.
- Checks `X-API-Key` against `ML_WEBHOOK_SECRET`.
- Updates a report to `verified` or `rejected`.
- If verified and the report has a `block_id`, checks whether a tender should be generated.

## 6. Backend Services

### Auth Service

File:

```text
backend/src/services/authService.ts
```

Responsible for:

- Registering users.
- Logging users in.
- Hashing passwords with bcrypt.
- Creating JWT access tokens.
- Creating JWT refresh tokens.
- Hashing stored refresh tokens.
- Refreshing tokens.
- Logging users out.
- Creating password reset tokens.
- Resetting passwords.
- Returning current user data.

Security behavior:

- Passwords are never stored directly.
- Refresh tokens are hashed before saving.
- Password reset tokens are also hashed.
- Reset tokens expire after 15 minutes.
- Resetting a password clears the existing refresh token.

### S3 Service

File:

```text
backend/src/services/s3Service.ts
```

Responsible for:

- Creating S3 presigned upload URLs.
- Creating S3 presigned download URLs.

The frontend uploads directly to S3 using the presigned upload URL, then sends the saved key to the backend report endpoint.

### AI Detection Service

File:

```text
backend/src/services/aiDetectionService.ts
```

Responsible for:

- Running the Python AI detection script.
- Reading local uploaded images.
- Updating report status based on AI result.

Important current limitation:

- It only validates local image keys like `uploads/example.jpg`.
- If the image key is for S3, backend AI validation is skipped.

### Tender Service

File:

```text
backend/src/services/tenderService.ts
```

Responsible for:

- Counting verified potholes in a block.
- Creating a tender when the count reaches the threshold.
- Returning tenders to admin screens.

Default logic:

- Threshold comes from `POTHOLE_TENDER_THRESHOLD`, default `5`.
- Estimated cost is `150` per pothole.

## 7. Backend Middleware

### Authentication Middleware

File:

```text
backend/src/middleware/auth.ts
```

It checks for a JWT in two places:

1. `Authorization: Bearer <token>` header.
2. `accessToken` cookie.

If valid, it attaches this to the request:

```text
req.user = { userId, role }
```

### Admin Middleware

File:

```text
backend/src/middleware/rbac.ts
```

It allows the request only when:

```text
req.user.role === "admin"
```

### Validation Middleware

File:

```text
backend/src/middleware/validate.ts
```

It uses Zod schemas to reject invalid request bodies before the route logic runs.

### Rate Limiting Middleware

File:

```text
backend/src/middleware/rateLimiter.ts
```

Limits:

- Uploads: 5 per 15 minutes.
- Login attempts: 5 per 15 minutes.
- General auth actions: 20 per 15 minutes.
- Token refresh: 10 per 15 minutes.

## 8. Database Architecture

File:

```text
backend/prisma/schema.prisma
```

### User

Stores:

- ID
- role: `public` or `admin`
- name
- email
- phone
- password hash
- theme preference
- hashed refresh token
- created date

Connected to:

- Many pothole reports.
- Many password reset tokens.

### PasswordResetToken

Stores:

- token hash
- expiry time
- used time
- user relationship

Used for one-time password reset links.

### Pothole

Stores:

- reporter ID
- image key
- geographic location as PostGIS point
- address notes
- block ID
- status
- created date

Statuses:

- `pending`
- `verified`
- `rejected`
- `fixed`

### Tender

Stores:

- block ID
- pothole count
- estimated cost
- tender status
- generated date

Statuses:

- `open`
- `assigned`
- `completed`

## 9. Web Frontend Architecture

Main location:

```text
frontend/src/
```

Important folders:

```text
frontend/src/app/          Next.js pages
frontend/src/components/   Reusable UI and map components
frontend/src/lib/          API client, Zustand store, utilities
frontend/src/types/        Shared frontend TypeScript types
```

### Web Pages

```text
frontend/src/app/page.tsx
```

Login/register page.

What it does:

- Lets a user sign in.
- Lets a new user register.
- Calls backend auth endpoints.
- Stores user data in the frontend Zustand store.
- Redirects admins to `/admin`.
- Redirects public users to `/dashboard`.

```text
frontend/src/app/dashboard/page.tsx
```

Public user dashboard.

What it does:

- Requires a logged-in user.
- Gets browser GPS location.
- Lets user choose a photo from camera or files.
- Tries to upload to S3.
- Falls back to local backend upload.
- Submits a pothole report.
- Shows the user their own report history.

```text
frontend/src/app/admin/page.tsx
```

Admin dashboard.

What it does:

- Requires logged-in admin user.
- Fetches all reports.
- Fetches map cluster data.
- Fetches tenders.
- Shows summary stats.
- Shows map view.
- Shows report list.
- Shows tender list.

```text
frontend/src/app/forgot-password/page.tsx
frontend/src/app/reset-password/page.tsx
```

Password reset screens.

### Web API Client

File:

```text
frontend/src/lib/api.ts
```

This is the frontend's wrapper around `fetch`.

It:

- Uses `NEXT_PUBLIC_API_URL`, defaulting to `http://localhost:4000/api/v1`.
- Sends credentials with requests so browser cookies work.
- Automatically tries `/auth/refresh` after a `401`.
- Exposes clean methods like:
  - `login`
  - `register`
  - `getMe`
  - `getPresignedUrl`
  - `uploadLocal`
  - `submitReport`
  - `getMyReports`
  - `getAdminReports`
  - `getMapClusters`
  - `getTenders`

### Web Store

File:

```text
frontend/src/lib/store.ts
```

Uses Zustand to store:

- logged-in user
- theme

It also persists:

- user in `localStorage`
- theme in `localStorage`

### Web Map

File:

```text
frontend/src/components/MapView.tsx
```

Uses:

- Leaflet
- OpenStreetMap tiles

It receives block cluster data from the admin API and shows markers. Each marker displays:

- block ID
- pothole count
- estimated cost

## 10. Mobile App Architecture

Main location:

```text
mobile/
```

Important folders:

```text
mobile/src/screens/       Mobile screens
mobile/src/lib/           API client, store, pothole detector
mobile/src/components/    Reusable mobile UI pieces
mobile/src/constants/     Theme values
mobile/assets/models/     ONNX AI model
```

### Current Mobile Entry Point

File:

```text
mobile/App.tsx
```

Currently the app opens only this screen:

```text
PotholeDetectorScreen
```

That means other screens exist in the repository, such as login, dashboard, admin, and profile screens, but they are not currently connected in the active navigation stack.

### Mobile API Client

File:

```text
mobile/src/lib/api.ts
```

It:

- Uses `EXPO_PUBLIC_API_URL`, defaulting to `http://10.0.2.2:4000/api/v1`.
- Stores access and refresh tokens with Expo SecureStore.
- Sends `Authorization: Bearer <token>`.
- Sends `X-Client-Platform: mobile`.
- Refreshes tokens when an API request receives `401`.

### Mobile Store

File:

```text
mobile/src/lib/store.ts
```

Uses Zustand to store:

- user
- theme
- authentication status
- hydration status
- report refresh version

It can:

- hydrate stored login state
- log out
- persist theme

### Mobile On-Device AI

File:

```text
mobile/src/lib/potholeDetector.ts
```

Model:

```text
mobile/assets/models/pothole_nano_best.onnx
```

Screen:

```text
mobile/src/screens/PotholeDetectorScreen.tsx
```

How it works:

1. User picks an image from camera or gallery.
2. The image is resized to `640 x 640`.
3. The resized image is converted to JPEG/base64.
4. JPEG data is decoded into pixels.
5. Pixel values are converted into a float tensor.
6. ONNX Runtime runs inference on the phone.
7. The output is parsed into detections.
8. If a detection confidence is at least `0.25`, the app says a pothole was detected.

Important point:

This mobile detection does not require the backend. It runs directly on the phone.

## 11. Main User Flow

### Public Web User Report Flow

```text
User opens frontend
  -> Login/Register page
  -> Auth API
  -> Backend creates JWT cookies
  -> User goes to dashboard
  -> Browser gets GPS location
  -> User selects photo
  -> Frontend asks backend for S3 upload URL
  -> Frontend uploads image to S3
      -> if S3 fails, upload image to backend local storage
  -> Frontend sends report data to backend
  -> Backend stores report in PostgreSQL/PostGIS
  -> Backend starts AI validation for local uploads
  -> User sees report in My Reports
```

### Admin Web Flow

```text
Admin logs in
  -> Frontend redirects to /admin
  -> Admin page calls admin APIs
  -> Backend checks JWT
  -> Backend checks role is admin
  -> Backend returns reports, map clusters, tenders
  -> Admin views report list, map, and tender information
```

### Mobile Detector Flow

```text
User opens mobile app
  -> App shows Pothole Detector screen
  -> User selects camera/gallery image
  -> App loads bundled ONNX model
  -> App resizes image
  -> App converts image into tensor
  -> App runs model locally
  -> App displays pothole/no pothole result
```

## 12. Authentication Connection

The same backend supports both web and mobile authentication.

### Web Auth

Web browser flow:

```text
Frontend login/register
  -> Backend returns user JSON
  -> Backend also sets HTTP-only cookies
  -> Browser sends cookies automatically on future requests
```

Cookies used:

- `accessToken`
- `refreshToken`

### Mobile Auth

Mobile flow:

```text
Mobile login/register
  -> Sends X-Client-Platform: mobile
  -> Backend includes refreshToken in JSON
  -> Mobile saves tokens in SecureStore
  -> Future requests send Authorization header
```

Header used:

```text
Authorization: Bearer <accessToken>
```

## 13. Image Upload Connection

There are two upload paths.

### Preferred Path: S3

```text
Frontend
  -> POST /api/v1/uploads/presigned-url
  -> Backend returns uploadUrl and key
  -> Frontend PUTs image directly to S3
  -> Frontend submits report with key
```

### Fallback Path: Local Upload

```text
Frontend
  -> POST /api/v1/uploads/local
  -> Backend saves image in backend/uploads
  -> Backend returns key like uploads/file.jpg
  -> Frontend submits report with key
```

Backend local files are served from:

```text
/api/v1/files
```

Access to local files requires authentication.

## 14. AI Validation Connection

There are two AI-related systems.

### Backend AI Validation

Files:

```text
backend/src/services/aiDetectionService.ts
backend/ai/detect_json.py
backend/ai/weights/pothole_nano_best.pt
```

Flow:

```text
Report submitted
  -> Backend inserts report as pending
  -> Backend starts validateReportWithAi in background
  -> AI script checks image
  -> If pothole: status becomes verified
  -> If not pothole: status becomes rejected
```

Current limitation:

Only local uploads are validated automatically by this backend service. S3 keys are skipped.

### Mobile AI Detection

Files:

```text
mobile/src/lib/potholeDetector.ts
mobile/assets/models/pothole_nano_best.onnx
```

Flow:

```text
Image picked on phone
  -> Image resized
  -> Image tensor created
  -> ONNX model runs locally
  -> Detection result shown immediately
```

This does not submit a report by itself in the current active mobile app.

## 15. Tender Connection

Tender logic is in:

```text
backend/src/services/tenderService.ts
```

The intended flow is:

```text
Potholes are verified
  -> System counts verified potholes in a block
  -> If count reaches threshold
  -> System creates tender
  -> Admin sees tender
```

Important current behavior:

- Tender generation is called from the ML webhook when a verified report has a `block_id`.
- The current report submission route does not assign `block_id`.
- Backend AI validation updates status but does not currently call tender generation.

So tender creation depends on reports having `block_id` and validation passing through the webhook path.

## 16. Environment Variables

### Backend

File expected:

```text
backend/.env
```

Important variables:

- `DATABASE_URL`
- `JWT_SECRET`
- `JWT_REFRESH_SECRET`
- `JWT_RESET_SECRET`
- `AWS_REGION`
- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `S3_BUCKET_NAME`
- `ML_WEBHOOK_SECRET`
- `FRONTEND_URL`
- `PORT`
- `SES_FROM_EMAIL`
- `AI_PYTHON_PATH`
- `AI_MODEL_PATH`
- `AI_CONFIDENCE_THRESHOLD`
- `AI_DETECTION_TIMEOUT_MS`
- `POTHOLE_TENDER_THRESHOLD`

### Frontend

File expected:

```text
frontend/.env.local
```

Important variable:

- `NEXT_PUBLIC_API_URL`

Example:

```text
NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1
```

### Mobile

File expected:

```text
mobile/.env
```

Important variable:

- `EXPO_PUBLIC_API_URL`

Example for Android emulator:

```text
EXPO_PUBLIC_API_URL=http://10.0.2.2:4000/api/v1
```

## 17. How To Run Locally

### Backend

```bash
cd backend
npm install
npx prisma migrate dev
npm run dev
```

Backend URL:

```text
http://localhost:4000
```

API base:

```text
http://localhost:4000/api/v1
```

Health check:

```text
http://localhost:4000/api/health
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Frontend URL:

```text
http://localhost:3000
```

### Mobile

```bash
cd mobile
npm install
npx expo start
```

For APK build details, see:

```text
mobile/APK_BUILD_STEPS.md
mobile/ON_DEVICE_DETECTION.md
```

## 18. File-by-File Guide

### Backend Files To Open First

```text
backend/src/index.ts
```

Start here to see how the backend is assembled.

```text
backend/prisma/schema.prisma
```

Open this to understand the database.

```text
backend/src/routes/auth.ts
backend/src/services/authService.ts
```

Open these together to understand login, register, refresh, logout, and password reset.

```text
backend/src/routes/reports.ts
```

Open this to understand pothole report creation and report listing.

```text
backend/src/routes/admin.ts
```

Open this to understand the admin dashboard data.

```text
backend/src/services/aiDetectionService.ts
```

Open this to understand backend AI validation.

```text
backend/src/services/tenderService.ts
```

Open this to understand tender creation.

### Frontend Files To Open First

```text
frontend/src/app/page.tsx
```

Login/register screen.

```text
frontend/src/app/dashboard/page.tsx
```

Public report submission dashboard.

```text
frontend/src/app/admin/page.tsx
```

Admin dashboard.

```text
frontend/src/lib/api.ts
```

Frontend-to-backend API calls.

```text
frontend/src/lib/store.ts
```

Frontend user and theme state.

```text
frontend/src/components/MapView.tsx
```

Admin map visualization.

### Mobile Files To Open First

```text
mobile/App.tsx
```

Current mobile app entry point.

```text
mobile/src/screens/PotholeDetectorScreen.tsx
```

Current visible mobile screen.

```text
mobile/src/lib/potholeDetector.ts
```

Mobile ONNX AI detection logic.

```text
mobile/src/lib/api.ts
mobile/src/lib/store.ts
```

Mobile API and authentication state logic.

## 19. Complete Architecture Diagram

```text
                 Web Browser
              Next.js Frontend
         frontend/src/app/*.tsx
                    |
                    | fetch with cookies
                    v
              Express Backend API
              backend/src/index.ts
                    |
        +-----------+-----------+
        |           |           |
        v           v           v
   Auth Routes  Report Routes  Admin Routes
        |           |           |
        v           v           v
 Auth Service   Prisma/PostGIS  Admin Queries
        |           |           |
        v           v           v
   users table   potholes table tenders table


Image Upload:

Frontend -> Backend presigned URL -> S3
Frontend -> Backend local upload -> backend/uploads


AI:

Local upload -> Backend AI Python script -> report status update
Mobile image -> ONNX Runtime on phone -> local detection result
Webhook ML result -> Backend webhook -> report status/tender check
```

## 20. Key Things To Explain In A Presentation

If you need to explain this project, use this order:

1. It is a pothole reporting system with web, backend, database, and mobile AI parts.
2. The backend is the center of the system.
3. The frontend and mobile app both talk to the backend API.
4. Authentication uses JWT. Web stores tokens in cookies, mobile stores them in SecureStore.
5. Reports store image keys and GPS coordinates.
6. GPS coordinates are stored in PostgreSQL using PostGIS.
7. Images are uploaded either to S3 or local backend storage.
8. Backend AI can validate local uploaded images.
9. Mobile AI can detect potholes directly on the phone using ONNX.
10. Admins can view reports, map clusters, and tenders.
11. Tender logic depends on verified potholes grouped by block.

## 21. Current Gaps Or Things To Know

These are not necessarily errors, but they are important when explaining the current code:

- The mobile app currently opens only the pothole detector screen.
- Other mobile screens exist, but they are not connected in `mobile/App.tsx`.
- Backend AI validation skips S3 images.
- Tender generation is tied to webhook validation with `block_id`.
- Normal report submission currently stores `block_id` as null.
- The admin page displays report images through S3 presigned download URLs.
- Local uploaded file viewing is protected by authentication.
- The project folder contains `.git`, but `git status` did not run successfully from the current workspace, so repository metadata may not be in a standard state.

## 22. Short Explanation

Pothole Reporter is built as a layered full-stack system. The web frontend handles user and admin screens, the backend API controls authentication and data, PostgreSQL/PostGIS stores reports with real map coordinates, S3 or local storage stores images, and AI components validate or detect potholes. The mobile app currently focuses on offline on-device pothole detection using an ONNX model.
