<p align="left">
  <img src="public/logo.svg" alt="Slip Saathi logo" width="56" />
</p>

# Slip Saathi — Java Spring Boot Voice Banking Help Desk

A multilingual **Java 21 + Spring Boot 3.4 + Maven + PostgreSQL** banking help desk that helps low-literacy and rural customers fill Cash Deposit slips, OTP-verified Cash Withdrawal slips, Fixed Deposit (FD) forms, Address Change requests (applied when served by staff), and online New Account KYC registrations in **Telugu, Hindi, and Indian English**.

---

## Run (Docker — Recommended)
Set a signing secret (`JWT_SECRET`, minimum 32 characters) and start PostgreSQL 16 + Java 21 Spring Boot (with embedded React UI) on port **8081**:
```powershell
$env:JWT_SECRET = "replace-with-a-random-32-plus-character-secret"
docker compose up --build
```
- **Customer Dashboard (no upfront login):** `http://localhost:8081/`
- **Unified Bank Personnel Login (`/admin` & `/staff`):** `http://localhost:8081/admin`

## Run Locally Without Docker (Java 21 + Maven + Node)
1. Build frontend into `dist/` (served automatically by Spring Boot from `../dist/`):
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
| **Sub-Manager 1 (`SUB_MANAGER`)** | `submgr.office1` | Rampur (`GSB-0142`) KYC Verify → Simulated SMS, High-Value Approvals, Office 1 Ledger |
| **Sub-Manager 2 (`SUB_MANAGER`)** | `submgr.office2` | Tenali (`GSB-0143`) KYC Verify → Simulated SMS, High-Value Approvals, Office 2 Ledger |
| **Bank Officer 1 (`OFFICER`)** | `officer.counter1` | Rampur Counter Token Queue & Settle Tickets (`MARK SERVED`) |
| **Bank Officer 2 (`OFFICER`)** | `officer.counter2` | Tenali Counter Token Queue & Settle Tickets (`MARK SERVED`) |

---

## Key Security & Banking Workflows
- **Existing Customer Quick Lookup:** Enter unique **10-digit Mobile** or **12-digit Account Number** on `/` to fetch masked identity (`XXXX XXXX 4521`) instead of re-entering everything.
- **New Customer KYC Onboarding:** Fill New Account form online → queues to **Sub-Manager & Bank Manager** portals → **"Verify & Send SMS"** activates the account and logs a simulated welcome SMS.
- **Mobile OTP + High-Value Maker-Checker:** Cash withdrawals require a **6-digit SHA-256 hashed OTP** (inspectable via the **Demo SMS Inbox** by logged-in staff when `SMS_MODE=demo`). Withdrawals above `₹50,000` require **Manager / Sub-Manager approval** before counter payout, and the `₹100,000` daily withdrawal limit is enforced at both ticket creation and counter payout.
- **ACID Ledger & Audit Trail:** Every counter deposit/withdrawal/FD settlement writes a single-entry `ledger_entries` row inside a database transaction with pessimistic locking (`@Lock(PESSIMISTIC_WRITE)` on ticket and account rows), `Idempotency-Key` deduplication, unique `(token_day, token)` numbers, BCrypt passwords, HttpOnly JWT cookies, brute-force lockout, and `audit_logs`.

## Optional Gemini Key
Copy `.env.example` to `.env` and set `GEMINI_API_KEY` to enable passbook JPEG OCR (`/api/passbook`) and Gemini cloud voice (`/api/speak`). Without it, all 185 pre-baked audio clips, browser speech, keypad, and buttons still work.

## Not Built
- **Real SMS delivery:** Uses simulated SMS (`notifications` table + staff-authenticated `/api/demo/sms` drawer in demo mode); no paid SMS provider is integrated.
- **FD records, interest & maturity:** FD settlement debits the account and logs an `FD_LOCK` ledger entry, with no separate FD schedule, interest calculation, or maturity handling.
- **Staff password change/reset & account statements:** No self-service password change/reset flow or downloadable customer account statements.
- **Ticket cancellation, cleanup & pagination:** Expired tickets are refused at serve time, with no cancel endpoint, background expiry sweep, or paginated list endpoints.
- **Automated PostgreSQL test suite:** Automated Spring Boot tests run against H2 in PostgreSQL compatibility mode; CI verifies Docker Compose + PostgreSQL boot and health endpoints.

## Tech Stack
- **Backend:** Java 21 LTS, Spring Boot 3.4, Spring Security 6, Spring Data JPA, Flyway, PostgreSQL 16, H2, JJWT, Maven 3.9
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, Web Speech API, Vitest
