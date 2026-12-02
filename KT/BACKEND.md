# Backend

Express/TypeScript backend in `backend/src`, normally port 4000. Startup requires JWT secrets and a database URL. Routes mounted under `/api/v1`: `auth`, `uploads`, `reports`, `webhooks`, `admin`, and `map`. `/api/health` checks the database with `SELECT 1`.

Important endpoints: auth register/login/refresh/logout/me/password flows; uploads presigned-url/local/evidence; reports create, offline-detection, list; webhook `POST /webhooks/ml-validation` with `x-api-key`; admin reports/map-clusters/tenders; map config/area search/options/current/reports. Exact validation is in the route files.

Report creation inserts a pending row and triggers asynchronous local AI validation. The road registry can consolidate nearby detections using a configurable radius, defaulting to 12 m and clamped to 3-50 m. Tender generation uses a configurable pothole threshold, defaulting to 5, and an estimated $150 per pothole.
