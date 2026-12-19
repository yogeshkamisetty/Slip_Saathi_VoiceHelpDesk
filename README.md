<p align="left">
  <img src="public/logo.svg" alt="Slip Saathi logo" width="56" />
</p>

# Slip Saathi — Local-First Voice Banking Help Desk (PWA)

A multilingual, **100% local-first** Progressive Web App (React 19 + TypeScript + Vite + Tailwind CSS + `IndexedDB`) that guides customers through **Cash Deposits**, **OTP-verified Withdrawals**, **Fixed Deposits**, **Address/KYC Requests**, and **Two-Tier Bank Permissions** in **Telugu, Hindi, and Indian English** (Tamil marked *Coming Soon*).

> **Local Demo Mode (On-Device):** This build runs completely standalone in the browser with **NO Java, Maven, PostgreSQL, Docker, or API key required**. All demo accounts, tickets, permissions, ledger entries, simulated SMS/OTP alerts, and audit logs live locally inside `IndexedDB` (`slip-saathi-local-db`) with automatic `localStorage` fallback. **No real bank CBS, live SMS delivery, Aadhaar e-KYC, or server-grade HSM is claimed.**

---

## Run Locally (PC)
```powershell
npm.cmd install
npm.cmd run dev
```
Open:
- **Customer Mobile/PWA App:** `http://localhost:8443/`
- **Branch Kiosk Layout:** `http://localhost:8443/kiosk`
- **Bank Authority Portal (`/admin`, `/staff`, `/login`):** `http://localhost:8443/admin`
- **Voice Accuracy Lab:** `http://localhost:8443/lab`
- **Product Demo Video:** `http://localhost:8443/video`
- **All-Screens Demo Switcher:** `http://localhost:8443/demo`

### Test Microphone on an Android Phone via USB (`secure context`)
Android Chrome blocks microphone access over plain `http://192.168.x.x`. Use USB port forwarding so the phone accesses `http://localhost:8443` (treated as a **secure context**):
```powershell
adb reverse tcp:8443 tcp:8443
```
Then open `http://localhost:8443` in Android Chrome.

---

## Demo Accounts & Staff Portal Credentials
Demo credentials are visible inside the collapsible **"Demo Credentials (Local Sandbox)"** panel on `/admin` and stored exclusively as **salted SHA-256 hashes** in `IndexedDB`:
- **Main Bank Manager (`ADMIN`, `ALL`):** `manager.admin` / `Admin@Smart2026`
- **Sub-Manager Rampur (`SUB_MANAGER`, `OFFICE_1`):** `submgr.office1` / `SubMgr1@2026`
- **Sub-Manager Tenali (`SUB_MANAGER`, `OFFICE_2`):** `submgr.office2` / `SubMgr2@2026`
- **Counter Officer Rampur (`OFFICER`, `OFFICE_1`):** `officer.counter1` / `Officer1@2026`
- **Counter Officer Tenali (`OFFICER`, `OFFICE_2`):** `officer.counter2` / `Officer2@2026`

Sample customer lookups: mobile `9848011223` / account `123456784521` (`SAVITRI DEVI`), sample passbook `50123456789` (`LAKSHMI DEVI`).

---

## Key Capabilities
- **Hybrid Conversational AI Buddy (`Ask Buddy`):** Auto-detects Telugu script, Devanagari, Tenglish, and Hinglish; answers `EXPLAIN`-first questions (FD, PAN/Form 60, senior bank-visit checklist, QR privacy) before showing clean wrapped action buttons. Powered by Gemini (`gemini-3.5-flash-lite` → `gemini-3.8-flash` fallback via Node-side `POST /api/buddy`) with seamless offline fallback to `localBuddy.ts`.
- **Multilingual Voice Input + Auto-Detect AI Mic + ElevenLabs Dynamic TTS:**
  - All 185 pre-baked MP3 clips (`public/audio/en/`, `hi/`, `te/`) play 100% offline with 4-way concurrent SW caching.
  - 1-tap spoken language pills (`Auto` | `EN` | `తెలుగు` | `हिन्दी`) in `BuddyDrawer`, safe `MediaRecorder` → `POST /api/transcribe` (12 s max, 1.5 MB cap, consent-gated), and optional **ElevenLabs Free-Tier TTS** (`POST /api/speak`, `eleven_v4_turbo` → `eleven_v4` retry, server 60-entry + client 40-entry Blob LRU caches, barge-in abort).
  - Never feeds Telugu/Hindi script into an English OS voice (`NO_OS_VOICE` guard); includes 1-click **Voice Check / Mic Doctor** and **Prompt Playback Plan Inspector** (`/lab`).
- **Two-Tier Permission Engine + Live 2-Tab Sync:**
  - **Tier 1 (`DIRECT`):** Cash Deposit (PAN/Form 60 reminder ≥ ₹50,000), Cash Withdrawal (≤ ₹50,000), Counter Queue Token, Cheque Deposit draft.
  - **Tier 2 (`APPROVAL_REQUIRED`):** High-Value Withdrawal (`> ₹50,000`), Fixed Deposit (FD), Address/KYC/Mobile Update, New Account Opening, Cheque Book Request, Nominee Update — approved in `/admin → Permissions`, synced live to **My Requests & Slips** via `BroadcastChannel("slip-saathi-sync")` (+ `localStorage` fallback).
- **Dual-Mode Printable A5 Slip + Cash Note Calculator + Family Checklist:** Default **QR-Masked Mode** for xerox shops (hides full account digits, encodes only opaque token ID `SLIPSAATHI:T:<token>`), collapsible `₹500–₹10 + Coins` calculator with ₹2,000 note warning, dotted cut/fold guide, translated wet-signature warning (*"DO NOT SIGN AT HOME"*), and **Copy Family Checklist** (zero raw 8+ digit numbers).
- **Elderly Accessibility & Offline Demo Resilience:** Header **`A+`** high-contrast mode (`.slip-saathi-hc`, 118% font, ≥48 px tap targets) and **`Simulate Village Offline Mode`** toggle forcing local AI & audio with zero network calls.
- **Local Ledger, Privacy & Audit Controls:** Shared `privacyScrubber` blocking PIN/OTP/CVV/MPIN/password and redacting 8+ digit runs, duplicate KYC approval blocked (`409`), true Maker-Checker enforcement (`403`), 30 s OTP cooldown, balanced double-entry paired ledger legs, SHA-256 tamper-evident audit hash chain + **Verify Hash Chain**, **Live Session Metrics**, and **Reset Local Demo Data**.

---

## Scripts
- `npm.cmd run dev` — Vite dev server on `:8443` (local mode + `/api/buddy`, `/api/transcribe`, `/api/speak` dev middleware; zero `localhost:8081` proxy errors)
- `npm.cmd run verify:audio` — Verify all 185 offline MP3 clips (`en` / `hi` / `te`)
- `.\node_modules\.bin\tsc.cmd --noEmit` — Strict TypeScript check
- `npm.cmd test` — Vitest suite (`174/174` tests across `12` files)
- `npm.cmd run build` — Production build to `dist/`
- `npm.cmd run preview` — Serve `dist/` locally

> Note: The legacy Java Spring Boot backend under `backend/` is preserved untouched as an optional remote-mode archive (`VITE_DATA_MODE=remote`).
