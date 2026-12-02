# Setup And Run

## Backend
From `backend`: install Node dependencies, provide `DATABASE_URL`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, and `JWT_RESET_SECRET`, generate Prisma client, apply the approved migration strategy, then run `npm run dev`. The backend defaults to port 4000.

## Website
From `frontend`: install dependencies and run the Next.js development command. The client default API base is `http://localhost:4000/api/v1`; set the environment override for another backend.

## Mobile
From `mobile`: install dependencies and run Expo. The mobile API base is supplied through `EXPO_PUBLIC_API_URL`. A development-only fallback login exists in `mobile/src/lib/citizenAuth.ts`; it is not a production credential.

## Local AI
From `backend`: install `backend/ai/requirements.txt`, ensure the model path exists, and run the backend. The Node bridge invokes `python ai/detect_json.py --model ... --source ... --conf 0.4`.

## FastAPI AI
From `backend/ai_server`: install `requirements.txt`, then run `powershell -ExecutionPolicy Bypass -File run_local.ps1`. Default port is 8001. Never expose the service publicly without its API-key and network controls.
