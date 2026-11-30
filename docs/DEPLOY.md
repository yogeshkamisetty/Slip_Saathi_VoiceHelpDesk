# Deploying Slip Saathi Live

Slip Saathi packages **both** the React frontend (`dist/`) and the Express 5 API (`dist-server/index.js`) into a single production Docker image (`Dockerfile`).

> **Important architecture note (why a single always-on container matters):**
> The backend keeps tickets (`A-001`, `A-002`, 2-hour expiry), daily metrics, and the 200-entry TTS cache **in memory** with no external database. Also, Chrome's Web Speech API requires **HTTPS** (`window.isSecureContext === true`) on mobile phones. Deploying the Docker image as a **single container behind HTTPS** is the cleanest, fastest, and most reliable way to go live.

---

## Option 1 (Best): Single Docker Image on Render / Google Cloud Run / Railway / Fly.io

One URL serves both the kiosk (`/`), staff desk (`/staff`), voice lab (`/lab`), and backend API (`/api/*`) over automatic HTTPS with zero CORS setup.

### A. Render (easiest 1-click via `render.yaml`)
1. Push this repository to GitHub.
2. In Render Dashboard → **New +** → **Blueprint** → select the repo (`render.yaml` is detected automatically).
3. Set `STAFF_PASSCODE` (and optional `GEMINI_API_KEY` for passbook scanning + cloud TTS).
4. Deploy. Open `https://<your-app>.onrender.com` and `https://<your-app>.onrender.com/staff`.

### B. Google Cloud Run (ideal for India via `asia-south1` Mumbai)
```bash
gcloud run deploy slip-saathi \
  --source . \
  --region asia-south1 \
  --allow-unauthenticated \
  --max-instances 1 \
  --min-instances 1 \
  --set-env-vars "STAFF_PASSCODE=your-strong-passcode,GEMINI_MODEL=gemini-3.8-flash,GEMINI_TTS_MODEL=gemini-3.8-flash-tts"
```
*(Add `GEMINI_API_KEY=...` via Secret Manager or `--set-env-vars` when enabling passbook OCR & cloud TTS. Keeping `--max-instances 1` ensures all kiosks and `/staff` share the same in-memory ticket queue.)*

### C. Local / Branch Server with Docker Compose
```bash
STAFF_PASSCODE=your-passcode GEMINI_API_KEY=your-key docker compose up -d --build
curl http://localhost:3000/api/health
```

---

## Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port bound on `0.0.0.0` |
| `STAFF_PASSCODE` | `demo123` | Passcode for `/staff` login (`X-Staff-Passcode`); **change in production** |
| `GEMINI_API_KEY` | `""` | Optional; enables `/api/passbook` and `/api/speak` when set |
| `GEMINI_MODEL` | `gemini-3.8-flash` | Gemini model for passbook OCR |
| `GEMINI_TTS_MODEL` | `gemini-3.8-flash-tts` | Gemini model for Kore TTS |
| `CORS_ORIGIN` | `""` | Optional comma-separated allowed origins when frontend is on a different domain |
| `VITE_API_BASE_URL` | `""` | Optional build-time backend origin for split frontend deploys |
