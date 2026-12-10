# Deploying Slip Saathi Live

Slip Saathi packages **both** the React frontend (`dist/`) and the Java 21 Spring Boot 3.4 backend (`app.jar`, with embedded static assets under `classpath:/static`) into a single production Docker image ([`Dockerfile`](../Dockerfile)).

> **Architecture note:**
> Tickets, accounts, OTP challenges, ledger entries, and audit logs are persisted in PostgreSQL via Flyway migrations (`V1`–`V4`). Chrome's Web Speech API requires **HTTPS** (`window.isSecureContext === true`) on mobile and desktop browsers, so deploy behind HTTPS in production and set `COOKIE_SECURE=true`.

---

## Option 1: Local / Branch Server with Docker Compose (PostgreSQL 16 + Spring Boot)

```bash
JWT_SECRET="replace-with-a-random-32-plus-character-secret" docker compose up -d --build
curl http://localhost:8081/api/health
```

- **Customer Kiosk:** `http://localhost:8081/`
- **Staff / Manager Login (`/admin` & `/staff`):** `http://localhost:8081/admin`

To seed the 5 demo staff accounts on an empty database, set `SEED_DEMO_DATA=true` along with `SEED_ADMIN_PASSWORD`, `SEED_SUBMGR1_PASSWORD`, `SEED_SUBMGR2_PASSWORD`, `SEED_OFFICER1_PASSWORD`, and `SEED_OFFICER2_PASSWORD`.

---

## Option 2: Render (via `render.yaml`)

1. Push this repository to GitHub.
2. In the Render Dashboard, choose **New +** → **Blueprint** and select this repository (`render.yaml` configures `PORT=8081`, auto-generated `JWT_SECRET`, and `SMS_MODE=demo`).
3. Configure your managed PostgreSQL `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`, and `SPRING_DATASOURCE_PASSWORD` environment variables (and set `COOKIE_SECURE=true`).
4. Optionally set `GEMINI_API_KEY` to enable passbook OCR (`/api/passbook`) and cloud TTS (`/api/speak`).

---

## Option 3: Local Development Without Docker (H2 Profile)

```bash
npm install
npm run build
cd backend
mvn spring-boot:run -Dspring-boot.run.profiles=h2
```

For Vite hot-reload on `:8443` proxied to `:8081`, run `npm run dev` in the repository root while Spring Boot runs on `:8081`.

---

## Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8081` | HTTP port bound by Spring Boot |
| `SPRING_DATASOURCE_URL` | `jdbc:postgresql://localhost:5432/slipsaathi` | PostgreSQL JDBC URL |
| `SPRING_DATASOURCE_USERNAME` | `slipsaathi` | PostgreSQL username |
| `SPRING_DATASOURCE_PASSWORD` | `slipsaathi_secret` | PostgreSQL password (override in production) |
| `JWT_SECRET` | *(required)* | HMAC signing secret (minimum 32 characters; required outside `h2` and `test` profiles) |
| `COOKIE_SECURE` | `false` | Set `true` behind HTTPS so session cookies are marked `Secure` |
| `SMS_MODE` | `demo` | `demo` exposes `/api/demo/sms` to logged-in staff for simulated SMS viewing |
| `SEED_DEMO_DATA` | `false` | Set `true` only to seed the 5 demo staff accounts using `SEED_*_PASSWORD` env vars |
| `HIGH_VALUE_THRESHOLD` | `50000` | Withdrawal threshold above which manager/sub-manager approval is required |
| `DAILY_WITHDRAWAL_LIMIT` | `100000` | Per-account daily withdrawal limit |
| `GEMINI_API_KEY` | `""` | Optional; enables `/api/passbook` and `/api/speak` when set |
| `GEMINI_MODEL` | `gemini-3.8-flash` | Gemini model for passbook OCR |
| `GEMINI_TTS_MODEL` | `gemini-3.8-flash-tts` | Gemini model for TTS |
| `CORS_ORIGIN` | `""` | Optional comma-separated allowed origins when frontend is hosted separately |
| `VITE_API_BASE_URL` | `""` | Optional build-time API origin for split frontend deploys |
