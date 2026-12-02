# Architecture

```text
Citizen -> Expo mobile / Next.js website
              | auth, location, evidence upload
              v
        Express API (/api/v1)
          |-- Prisma -> PostgreSQL + PostGIS
          |-- S3 presigned/local file storage
          |-- local Python YOLO subprocess
          |-- internal webhook from private AI service
              v
        reports -> AI validation -> road_issues -> admin map/tenders
```

The local path runs `backend/ai/detect_json.py` from the Node service. The standalone path exposes FastAPI image/video endpoints and can be called privately by an AWS API package. These are related deployment variants, not proof that every environment is simultaneously active.
