# Project Identity

**Name:** Pothole Reporter  
**Purpose:** Collect geolocated road-condition evidence, run AI validation, display issues on maps, and support administrative verification/tender workflows.  
**Primary users:** Citizens/reporters and administrators.  
**AI role:** Image/video road-condition detection; the model is advisory to the reporting workflow, not a depth or structural-severity measurement system.

The system is split into `frontend` (Next.js), `mobile` (Expo), `backend` (Express/TypeScript/Prisma), and AI packages under `backend/ai`, `backend/ai_server`, and AWS deployment snapshots.
