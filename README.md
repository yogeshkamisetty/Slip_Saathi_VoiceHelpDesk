# Slip Saathi — Java Spring Boot Voice Banking Help Desk

A secure, multilingual **Java 21 + Spring Boot 3 + Maven + PostgreSQL** banking help desk that helps low-literacy and rural customers fill Cash Deposit slips, OTP-verified Cash Withdrawal slips, Fixed Deposit (FD) forms, Address Change forms, and online New Account KYC registrations in **Telugu, Hindi, and Indian English**.

---

## Run (Docker — Recommended)
```powershell
docker compose up --build
```
Starts PostgreSQL 16 + Java 21 Spring Boot (with embedded React UI) on port **8081**:
- **Customer Dashboard (no upfront login):** `http://localhost:8081/`
- **Unified Bank Personnel Login (`/admin` & `/staff`):** `http://localhost:8081/admin`

## Run Locally Without Docker (Java 21 + Maven + Node)
1. Build frontend & copy into Spring Boot static assets (or run Vite proxy):
   ```powershell
   npm install
   npm run build
   ```
2. Run Spring Boot on port **8081** using the local H2 file profile (or PostgreSQL):
   ```powershell
   cd backend
   mvn spring-boot:run -Dspring-boot.run.profiles=h2
   ```
   *(Or run `npm run dev` on `:8443` while Spring Boot runs on `:8081` — Vite proxies `/api` to `localhost:8081` automatically.)*

---

## Seeded Bank, Accounts & Staff Roles
**Bank:** `Grameen Sahakari Bank` across 2 Sub-Offices (`GSB-0142` Rampur Main, `GSB-0143` Tenali Sub-Office) with **9 demo customer accounts** (e.g. mobile `9848011223` / account `123456784521`, and sample passbook `50123456789` for `LAKSHMI DEVI`).

Demo staff accounts are only seeded when `SEED_DEMO_DATA=true` and passwords are provided via environment variables (`SEED_ADMIN_PASSWORD`, `SEED_SUBMGR1_PASSWORD`, `SEED_SUBMGR2_PASSWORD`, `SEED_OFFICER1_PASSWORD`, `SEED_OFFICER2_PASSWORD`):

| Role | Username | Permissions |
|---|---|---|
| **Main Bank Manager (`ADMIN`)** | `manager.admin` | All branches, KYC Verify, High-Value `> ₹50,000` Approvals, Staff CRUD, Audit Logs |
| **Sub-Manager 1 (`SUB_MANAGER`)** | `submgr.office1` | Rampur (`GSB-0142`) KYC Verify → SMS, High-Value Approvals, Ledger |
| **Sub-Manager 2 (`SUB_MANAGER`)** | `submgr.office2` | Tenali (`GSB-0143`) KYC Verify → SMS, High-Value Approvals, Ledger |
| **Bank Officer 1 (`OFFICER`)** | `officer.counter1` | Rampur Counter Token Queue & Settle Tickets (`MARK SERVED`) |
| **Bank Officer 2 (`OFFICER`)** | `officer.counter2` | Tenali Counter Token Queue & Settle Tickets (`MARK SERVED`) |

---

## Key Security & Banking Workflows
- **Existing Customer Quick Lookup:** Enter unique **10-digit Mobile** or **12-digit Account Number** on `/` to fetch masked identity (`XXXX XXXX 4521`) instead of re-entering everything.
- **New Customer KYC Onboarding:** Fill New Account form online → queues to **Sub-Manager & Bank Manager** portals → **"Verify & Send SMS"** activates the account and sends a welcome SMS.
- **Mobile OTP + High-Value Maker-Checker:** Cash withdrawals require a **6-digit SHA-256 hashed OTP** sent to mobile (inspectable via **Demo SMS Inbox** in demo mode). Withdrawals above `₹50,000` require **Manager / Sub-Manager approval** before counter payout.
- **Double-Entry ACID Ledger & Audit Trail:** Every counter deposit/withdrawal/FD settlement writes an atomic `ledger_entries` row with pessimistic DB locking (`@Lock(PESSIMISTIC_WRITE)`), `Idempotency-Key` deduplication, BCrypt passwords, HttpOnly JWT cookies, brute-force lockout, and immutable `audit_logs`.

## Optional Gemini Key
Copy `.env.example` to `.env` and set `GEMINI_API_KEY` to enable passbook JPEG OCR (`/api/passbook`) and Gemini cloud voice (`/api/speak`). Without it, all 185 pre-baked audio clips, browser speech, keypad, and buttons still work.

## Tech Stack
- **Backend:** Java 21 LTS, Spring Boot 3.4, Spring Security 6, Spring Data JPA, Flyway, PostgreSQL 16, H2, JJWT, Maven 3.9
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, Web Speech API, Vitest
