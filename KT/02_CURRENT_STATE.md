# Current State

## Present
- Product source exists for website, mobile app, backend, Prisma/PostGIS schema, local AI subprocess, and standalone FastAPI AI service.
- Current local model integration points to `backend/ai/weights/road_condition_yolov12n.pt`.
- Three-class training evidence exists in `training results -complete 100 epochs.txt` and `backend/ai/runs/road_condition/yolov12n_three_class_50ep/args.yaml`.
- ONNX exports and AWS-ready copies exist.

## Not established by this audit
- Live deployment health, production secrets, live database rows, or current cloud service status.
- A single authoritative publication result across all paper files.
- A current YOLOv8n checkpoint. Historical references exist, but the `.pt` path is absent from the current workspace.

## Safe operating posture
Treat the current implementation and hashed artifacts as fixed. Any model or dataset change requires a new version, new hash, new evaluation record, and owner approval.
