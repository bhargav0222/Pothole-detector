# Codebase Map

| Area | Primary locations | Responsibility |
|---|---|---|
| Backend entry | `backend/src/index.ts` | Express, middleware, route mounting, health |
| Auth | `backend/src/routes/auth.ts`, `backend/src/middleware/auth.ts` | JWT, refresh, password flows, roles |
| Reports | `backend/src/routes/reports.ts` | Create/list/offline reports and AI trigger |
| AI bridge | `backend/src/services/aiDetectionService.ts` | Local Python subprocess |
| Road registry | `backend/src/services/roadIssueRegistry.ts` | Deduplication and AI road analysis persistence |
| Tenders | `backend/src/services/tenderService.ts` | Threshold-based tender creation |
| Local detector | `backend/ai/detect_json.py` | JSON image inference |
| FastAPI detector | `backend/ai_server/app/main.py`, `detector.py` | Image/video service |
| Website | `frontend/src` | Citizen/admin web UX |
| Mobile | `mobile/App.tsx`, `mobile/src` | Capture, offline queue, map, auth |
| Database | `backend/prisma/schema.prisma`, `backend/prisma/migrations` | Postgres/PostGIS schema |
| Model | `backend/ai/weights` | Current PT/ONNX artifacts |
| Deployment | `transferable_to_aws_server`, `backend/aws-*` | AWS-oriented snapshots |
