# Decision Log

| Decision | Evidence | Status |
|---|---|---|
| Use YOLOv12n road-condition checkpoint in local integration | `aiDetectionService.ts`, hashed PT | Current |
| Keep three labels in standalone service | `config.py`, `detector.py` | Current |
| Support local upload fallback as well as presigned storage | upload routes and client | Current |
| Aggregate nearby reports into road issues | `roadIssueRegistry.ts`, PostGIS schema | Current |
| Keep AWS AI as private service package | AWS README/systemd/network notes | Deployment target/snapshot |
| Treat publication claims as separate evidence until reconciled | conflicting artifacts | Required governance |
