# Fresh-AI Handoff

You are inheriting **Pothole Reporter**, a full-stack citizen road-condition reporting system with a YOLOv12n road-condition detector. The product has a Next.js website, Expo mobile app, Express/Prisma backend, PostgreSQL/PostGIS data model, S3/local evidence upload paths, and separate local/AWS AI service variants.

Do not retrain, replace weights, alter dataset labels, change APIs, or delete artifacts until the owner approves it. Start by reading `CONFLICTS_AND_TRUTH.md`; several publication artifacts and historical notes describe different evaluation protocols.

Current integration defaults to `backend/ai/weights/road_condition_yolov12n.pt`. Its SHA-256 is `ECFC50C74C84F2C0ECAD059AC1A7576E958FFDE6DB4D825A7E7872AB0471E79A`. The local AI service defaults to confidence `0.40`, image size `640`, and labels `pothole`, `crack`, `unpaved_or_heavy_damage`. The checked training log records pretrained initialization, 50 epochs, AdamW, AMP, and a fused 6.3 GFLOPs model.

Use `README.md`, `backend/src/index.ts`, `backend/src/services/aiDetectionService.ts`, `backend/ai_server/app/main.py`, and `backend/prisma/schema.prisma` as primary implementation references.
