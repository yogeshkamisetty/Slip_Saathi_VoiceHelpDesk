# Slip Saathi — Project Documentation (Updated)

**Edition:** December 2026 | **Package:** `slip-saathi` (`1.0.0`) | **Runtime Mode:** Local-First PWA (`VITE_DATA_MODE=local`, Vercel-Ready)  
**Supported Languages:** English (`en-IN`), Hindi (`hi-IN` / हिन्दी), Telugu (`te-IN` / తెలుగు) — Tamil marked *Coming Soon*

> **Honest Sandbox Notice — Local Demo Mode (On-Device):** This build runs completely standalone in the browser via Vite 8 + React 19 + TypeScript + `IndexedDB` (`slip-saathi-local-db`, with `localStorage` fallback). **No Java, Maven, PostgreSQL, Docker, or API key is required** to run, demo, test, or build. Simulated OTP/SMS, seeded *Grameen Sahakari Bank* accounts, offline passbook preview, and client-side permissions are strictly labeled **Local Demo Mode (On-Device)**. No live bank CBS, telecom DLT SMS delivery, Aadhaar e-KYC, or hardware HSM security is claimed.

---

## 1. Executive Summary & Problem Statement

Millions of rural citizens and senior citizens still struggle with dense English bank slips—relying on strangers or xerox-shop operators and risking accidental exposure of full account numbers, Aadhaar IDs, or OTPs. Cloud-only voice apps also stall on weak village internet or devices lacking Telugu/Hindi OS voice packs.

**Slip Saathi** transforms any mobile phone or branch kiosk into a calm, privacy-first, multilingual voice banking help desk:
- Works **100% locally in the browser** with 185 verified offline MP3 voice prompts (`en`, `hi`, `te`).
- Enforces a **Two-Tier Permission Engine** (`DIRECT` vs `APPROVAL_REQUIRED`) before sensitive forms unlock.
- Includes **Ask Buddy**, a Hybrid Conversational AI assistant (`EXPLAIN`-first, script auto-detection, Gemini cloud + instant offline fallback).
- Supports **true Auto-Detect AI Mic (`/api/transcribe`)** and **optional ElevenLabs Free-Tier dynamic TTS (`/api/speak`)** strictly for Buddy replies.
- Prints **QR-Masked A5 slips** with dotted cut/fold guides, wet-signature warnings, cash denomination calculators, and masked **Family Helper Checklists**.

---

## 2. End-to-End Architecture

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│  CLIENT BROWSER (Mobile-First PWA / Kiosk Toggle — Zero Backend Required)    │
│  ┌────────────────┐  ┌───────────────────┐  ┌──────────────────────────────┐ │
│  │ Voice Wizard   │  │ Ask Buddy Drawer  │  │ Staff / Admin Portal (/admin)│ │
│  │ EN / HI / TE   │  │ Auto|EN|తెలుగు|हिन्दी │  │ ADMIN / SUB_MANAGER / OFFICER│ │
│  │ 185 MP3 clips  │  │ EXPLAIN-first AI  │  │ Permissions, KYC, Ledger,    │ │
│  │ Mic Doctor     │  │ Offline Fallback  │  │ FD Records, SHA-256 Audit    │ │
│  └───────┬────────┘  └────────┬──────────┘  └──────────────┬───────────────┘ │
│          │                    │                            │                 │
│  ┌───────▼────────┐  ┌────────▼──────────┐  ┌──────────────▼───────────────┐ │
│  │ src/speech/    │  │ src/buddy/        │  │ src/data/ (Local-First DB)   │ │
│  │ input.ts (STT) │  │ privacyScrubber   │  │ IndexedDB slip-saathi-local  │ │
│  │ aiRecorder.ts  │  │ buddyRouter.ts    │  │ localStorage fallback        │ │
│  │ output.ts (TTS)│  │ localBuddy.ts     │  │ liveSync (BroadcastChannel)  │ │
│  │ Blob LRU (40)  │  └────────┬──────────┘  └──────────────────────────────┘ │
└──┴────────────────┴───────────┼──────────────────────────────────────────────┘
                                │ POST only (uncached in SW; bypassed offline)
┌───────────────────────────────▼──────────────────────────────────────────────┐
│  SHARED WEB-STANDARD HANDLERS (Pure Fetch API • Same Code Local & Vercel)    │
│  • Vite Dev/Preview Middleware (vite.config.ts loadEnv — Node-side only)     │
│  • Vercel Serverless Functions (api/buddy.ts, api/transcribe.ts, api/speak.ts)
│  ├─ shared/privacyScrubber.ts   → Blocks PIN/OTP/CVV/MPIN; redacts 8+ digits │
│  ├─ shared/buddyHandler.ts      → Gemini 3.5 Flash-Lite → 3.8 Flash fallback │
│  ├─ shared/transcribeHandler.ts → Gemini Audio STT (<=1.5 MB, auto-detect)   │
│  └─ shared/ttsHandler.ts        → ElevenLabs eleven_v4_turbo → eleven_v4     │
└──────────────────────────────────────────────────────────────────────────────┘
  Legacy Archive: backend/ (Spring Boot / Java) — preserved untouched, unused.
```

---

## 3. Application Routes

| Route | Purpose |
| :--- | :--- |
| `/` | Mobile-first PWA customer app (≥48 px touch targets, floating **Ask Buddy**, **A+**, **Offline Demo**, **Voice Check**) |
| `/kiosk` | Branch tablet / kiosk full-width layout toggle |
| `/admin`, `/staff`, `/login` | Role-scoped Staff & Manager Portal (Counter Queue, QR/Token Lookup, Tier 2 Permissions, KYC Queue, Double-Entry Ledger, FD Records, Staff CRUD, Audit Logs + **Verify Hash Chain**, **Live Session Metrics**) |
| `/lab` | Engineering Voice Lab: live EN/HI/TE/TA parser benchmark + **Prompt Playback Plan Inspector** |
| `/demo` | Interactive Demo Switcher covering every screen |
| `/video` | Guided demo walkthrough player |

---

## 4. Two-Tier Permission Engine & Form Catalog

Enforced directly inside `src/data/localApi.ts` (`createTicket()`), so no UI bypass can skip authority approval:

| Form Code | Tier | Service | Rules & Controls |
| :--- | :--- | :--- | :--- |
| `deposit` | `DIRECT` | Cash Deposit Slip | Immediate fill; PAN / Form 60 reminder at ≥ ₹50,000; optional note calculator + ₹2,000 note guard |
| `withdraw` | `DIRECT` | Cash Withdrawal (≤ ₹50,000) | Immediate fill; demo OTP required for linked accounts; daily limit ₹1,00,000 |
| `help` / `token` | `DIRECT` | Queue Token & Help | Passbook print token, pension check, general counter assistance |
| `cheque_deposit` | `DIRECT` | Cheque Deposit (Draft) | Draft cheque deposit slip token |
| `withdraw_high` | `APPROVAL_REQUIRED` | High-Value Withdrawal (> ₹50,000) | Auto-upgraded by Buddy & API; requires `PERMISSION_APPROVED` before unlock |
| `fd` | `APPROVAL_REQUIRED` | Fixed Deposit (FD) Booking | Approval → OTP → ticket → FD record (`principal`, `tenureCode`, `interestRate`, `maturityDate`) |
| `address` | `APPROVAL_REQUIRED` | Address / KYC / Mobile Update | Sensitive profile update; branch approval required first |
| `new_account` | `APPROVAL_REQUIRED` | New Account Opening (KYC) | Enters `PENDING_VERIFICATION` KYC queue |
| `cheque_book` / `nominee` | `APPROVAL_REQUIRED` | Cheque Book / Nominee Update | Branch-scoped approval lifecycle (`48h` TTL, mandatory reject reason) |

**Lifecycle:** `PERMISSION_PENDING` → `PERMISSION_APPROVED` (`approvedBy`, `approvalCode`, `expiresAt +48h`) OR `PERMISSION_REJECTED` (`decisionReason`) → `FORM_FILLED` → `EXPIRED` / `CANCELLED`.

---

## 5. Multilingual Voice Pipeline (STT + Auto AI Mic + TTS)

### 5.1 Browser Mic Input (`src/speech/input.ts`)
- **Fixed stuck loading spinner across EN / HI / TE:** Chromium `processLocally` is **opt-in only** (`preferOnDevice = false`), preventing hangs when on-device language packs are missing.
- **`onstart` immediate feedback + 500 ms hard-finalize:** Clears the `"starting"` spinner immediately and prevents permanent hangs if `onend` never fires.
- **No silent Telugu/Hindi → English swap:** `language-not-supported` throws a clear localized message (`ui.langNotSupported`) instead of transcribing Telugu as `en-IN`.
- **Script-aware alternative selection:** Requests `maxAlternatives = 3` and prefers Telugu/Devanagari script candidates for `te-IN` / `hi-IN`.
- **Interim rescue & timeouts:** Preserves `lastInterimText` on timeout/`no-speech`; delays `noSpeechTimer` until `onaudiostart` (6 s startup watchdog); 800 ms bounded cancel.

### 5.2 Auto-Detect AI Mic (`/api/transcribe` + `src/speech/aiRecorder.ts`)
- **1-tap Spoken Language Pill Row** inside `BuddyDrawer`: **`Auto`** | **`EN`** (`en-IN`) | **`తెలుగు`** (`te-IN`) | **`हिन्दी`** (`hi-IN`), persisted in `localStorage` (`slip-saathi.buddyVoiceLang`).
- **Consent-gated `MediaRecorder`:** Safe MIME picker (`audio/webm;codecs=opus` → `audio/webm` → `audio/mp4` → `audio/ogg`), hard **12 s** max cap, all tracks stopped cleanly on finish/cancel/unmount, zero local audio blob persistence.
- **`shared/transcribeHandler.ts`:** Pure Fetch API, `POST` only (`405`), JSON `415`, MIME allowlist (strips `;codecs=...`), **1.5 MB** decoded cap (`413`), `503 KEY_NOT_SET` when key blank, `x-goog-api-key` header, `gemini-3.5-flash-lite` → `gemini-3.8-flash` fallback, zero `temperature`/`top_p`/`top_k`, transcribe-only JSON schema `{ transcript, detectedLang }`, `Cache-Control: no-store`.
- Every transcript passes through `privacyScrubber` **before** display, chat history, or `/api/buddy`.

### 5.3 Offline MP3s + ElevenLabs Free-Tier Dynamic TTS
- **185 verified offline MP3 clips:** `en` (64), `hi` (61), `te` (60) — verified via `npm.cmd run verify:audio`; Tamil marked *Coming Soon* (0 404 requests).
- **4-way concurrent SW preloading:** `public/sw.js` (`slip-saathi-shell-*`, `slip-saathi-audio-*`) lazily caches only the active language pack and never caches `/api/*`.
- **Dynamic Buddy TTS (`shared/ttsHandler.ts` + `src/speech/output.ts`):**
  - Strictly for dynamic AI Buddy replies (opt-in toggle in `BuddyDrawer`, persisted in `slip-saathi.buddy-tts-mode`).
  - `prepareTextForTts()` strips markdown/arrows/emojis and converts `₹80,000` → speakable words (`80000 రూపాయలు` / `80000 रुपये` / `80000 rupees`).
  - Clean **sentence-boundary truncation ≤ 280 chars** (avoids `400` failures on long replies).
  - Always sends detected `replyLang` (`te` / `hi` / `en`) as `language_code`.
  - Automatic **1-time retry to `eleven_v4`** if `eleven_v4_turbo` returns `400`/`404`.
  - Server LRU cache (**60 entries**) + client Blob LRU cache (**40 entries** → Replay uses **0 extra credits**); barge-in `AbortController` stays under Free-tier 2-concurrent limit.
  - **Strict `NO_OS_VOICE` guard:** Never feeds Telugu/Hindi script into an English OS voice. Shows honest notice & safe tooltip reason (`KEY_NOT_SET`, `UPSTREAM_400`, `NO_OS_VOICE`, `OFFLINE_SIMULATED`).
  - Synchronous `voiceOutput.unlock()` called at the start of Mic, Send, Quick-Chip, and Replay taps.
- **Voice Check / Mic Doctor:** `listAvailableVoiceLanguages()` calls `ensureVoicesLoaded()` **once** (**8 s → ≤ 2 s** worst case).

---

## 6. Hybrid AI Buddy (`shared/buddyHandler.ts` + `src/buddy/`)

- **`detectMessageLang()`:** Auto-detects Telugu Unicode (`\u0C00-\u0C7F`), Devanagari (`\u0900-\u097F`), Tenglish (`ante enti`, `kavali`, `cheyali`, `naku`), and Hinglish (`kya hai`, `kaise`, `chahiye`).
- **`EXPLAIN`-first intent priority:** Questions run before `NAVIGATE_FORM` across FD, deposit, withdraw, Tier 1 vs Tier 2/permissions, PAN/Form 60, ₹2,000 note rejection, documents/bank-visit checklist (including senior-citizen Telugu prompt *"నేను వృద్ధుడిని, బ్యాంకుకు ఏమేం తీసుకురావాలి?"*), address change, new account, and QR/xerox safety.
- **Balanced action labels:** Clean wrapped buttons with balanced parentheses (e.g., `Start FD Request (Needs Permission)`).
- **Gemini hardening:** `x-goog-api-key` header only, `gemini-3.5-flash-lite` → `gemini-3.8-flash` fallback, zero `temperature`/`top_p`/`top_k`, history trimmed to last 6 turns ending in `user`, `withdraw > ₹50,000` auto-upgraded to `withdraw_high`, unknown form codes stripped.
- **Safe fallback diagnostics:** Records/shows only safe non-secret codes (`KEY_NOT_SET`, `UPSTREAM_404`, `HTTP_429`, `TIMEOUT`, `BAD_JSON`, `SIMULATED_OFFLINE`).

---

## 7. Security, Privacy & Banking Integrity

| Control | Implementation |
| :--- | :--- |
| **Shared Privacy Scrubber** | `shared/privacyScrubber.ts` blocks `pin`, `otp`, `cvv`, `mpin`, `password` (+ Hindi/Telugu/Tenglish/Hinglish equivalents) and redacts 8+ digit runs to `[REDACTED_NUMBER]` while preserving currency amounts. |
| **Secret Hygiene** | Keys loaded strictly Node-side via `loadEnv()`. Zero `VITE_GEMINI_API_KEY` or `VITE_ELEVENLABS_API_KEY`. Non-printing scan confirms 0 hardcoded `sk_`/`AIza` keys across `src/`, `shared/`, `api/`, and `dist/`. |
| **Salted SHA-256 Auth & OTP** | Web Crypto salted SHA-256 for staff logins (5 fails → 15 min lockout) and OTP challenges (30 s cooldown, 5 min expiry, 5 max attempts, constant-time compare). |
| **Duplicate KYC Guard** | `verifyAccount()` blocks repeat verify/reject calls with `409 KYC_ALREADY_DECIDED`. |
| **True Maker-Checker** | Separate `approvedBy`, `servedBy`, `cancelledBy`. `serveTicket()` rejects same-user payout with `403 MAKER_CHECKER_VIOLATION`. |
| **Double-Entry Paired Ledger** | Atomic paired legs via `dbPutMany("ledger", [...])` with `entryGroupId`, `debitCredit`, and `contraAccount` (`BRANCH_CASH_VAULT`, `FD_LIABILITY`, `CUSTOMER_OPENING`). |
| **SHA-256 Audit Hash Chain** | Incremental `prevHash`/`entryHash` chain + Admin **Verify Hash Chain** tamper detector. |
| **Zero-PII QR & Checklist** | QR encodes only opaque token ID (`SLIPSAATHI:T:<token>`). **Copy Family Checklist** masks to last-4 only and scrubs 8+ digit runs. |
| **API & XSS Hardening** | `POST`-only (`405`), JSON `Content-Type` (`415`), byte caps (`16 KB` Buddy / `4 KB` TTS / `1.5 MB` audio), `Cache-Control: no-store`, 0 `dangerouslySetInnerHTML`/`eval()`, trilingual DPDP consent modals. |

---

## 8. Demo-Ready Polish Upgrades

1. **Live 2-Tab Sync (`src/data/liveSync.ts`):** `BroadcastChannel("slip-saathi-sync")` (+ `localStorage` fallback) pushes non-PII signals; approving in `/admin` immediately pops *"Permission Approved — Tap to Continue Slip"* in the customer tab.
2. **Indian Deposit Denomination Calculator (`src/utils/denomination.ts`):** Optional collapsible grid (`₹500–₹10 + Coins`), auto-sum, mismatch alert + 1-tap *Use Sum as Amount*, and withdrawn **₹2,000 note warning**.
3. **Simulate Village Offline Mode (`src/data/offlineMode.ts`):** Forces `localBuddy.ts` and skips `/api/transcribe` & `/api/speak` without touching network or drafts; displays amber top banner.
4. **Elderly Accessibility (`A+` / `.slip-saathi-hc`):** 118% font scale, high-contrast black/white cards, ≥48 px tap targets, persisted in `slip-saathi.a11y`.
5. **Masked Family Helper Checklist (`src/utils/familyChecklist.ts`):** Copyable EN/TE/HI bank-visit summary with zero raw 8+ digit numbers.
6. **A5 Print Polish & Live Session Metrics:** Dotted cut/fold guide, translated red wet-signature box (*"DO NOT SIGN AT HOME"*), **QR-Masked Xerox Safe** shield, and real Staff Portal metrics (tickets, Tier 2 escalations, privacy/OTP blocks, `0` raw digits in QR).

---

## 9. Seeded Demo Accounts & Staff Credentials (Local Sandbox)

- **Bank:** *Grameen Sahakari Bank* — `GSB-0142` (Rampur Main, `OFFICE_1`) & `GSB-0143` (Tenali Sub-Office, `OFFICE_2`).
- **Sample Customers:** Mobile `9848011223` / A/C `123456784521` (`SAVITRI DEVI`), Sample Passbook `50123456789` (`LAKSHMI DEVI`), Pending KYC #9 (`SUBBA RAO PATEL`).
- **Staff Users** *(visible inside collapsible **Demo Credentials (Local Sandbox)** panel on `/admin`, stored as salted SHA-256 hashes)*:
  - `manager.admin` (`ADMIN`, `ALL`)
  - `submgr.office1` (`SUB_MANAGER`, `OFFICE_1`)
  - `submgr.office2` (`SUB_MANAGER`, `OFFICE_2`)
  - `officer.counter1` (`OFFICER`, `OFFICE_1`)
  - `officer.counter2` (`OFFICER`, `OFFICE_2`)

---

## 10. Verified Build, Test & Hygiene Metrics

| Check | Result | Details |
| :--- | :--- | :--- |
| Legacy brand name scan | **0 matches** | Verified case-insensitively across English, hyphen/underscore/camel variants, Telugu & Hindi |
| `npx tsc --noEmit` | **0 errors** | Strict TypeScript across `src`, `seed`, `shared`, `api`, `vite.config.ts` |
| `npm.cmd run verify:audio` | **185 / 185 PASS** | `en`: 64, `hi`: 61, `te`: 60 — zero missing, empty, or orphaned MP3s |
| `npm.cmd test` (Vitest) | **174 / 174 PASS** | 12 test files (`parser`, `buddy`, `speech`, `multilingual`, `machine`, `localApi`, `ui`, `qr`, `api`, `polish`, `words`, `format`) |
| `npm.cmd run build` (Vite 8) | **0 errors, 0 warnings** | 817 ms; entry chunk `index`: **175.75 kB** (48.17 kB gzip); lazy chunks split cleanly |
| Non-printing secret scan | **PASS** | 0 `VITE_GEMINI_API_KEY`, 0 `VITE_ELEVENLABS_API_KEY`, 0 hardcoded `sk_`/`AIza` keys |

---

## 11. Local Run, Android USB Mic & Vercel Deploy

### Local Run (Windows PowerShell)
```powershell
cd C:\Users\rakes\slip\Slip_Saathi_VoiceHelpDesk-main
npm.cmd run dev
```
Open **`http://localhost:8443/`** and press **`Ctrl + Shift + R`** once so the renamed `slip-saathi-local-db`, `slip-saathi.*` `localStorage` keys, and `slip-saathi-*` Service Worker cache load cleanly.

### Android Phone Mic via USB
```powershell
adb reverse tcp:8443 tcp:8443
```
Open `http://127.0.0.1:8443/` in Android Chrome (counts as a secure context).

### Optional Live AI Keys (`.env.local`, gitignored)
```env
VITE_DATA_MODE=local
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
ELEVENLABS_API_KEY=
ELEVENLABS_VOICE_ID=JBFqnCBsd6RMkjVDRZzb
ELEVENLABS_MODEL_ID=eleven_v4_turbo
```

### Vercel Deployment
- `vercel.json` rewrites non-`/api/*` routes to `/index.html` and excludes `{public,backend,docs,src}/**` from serverless bundles.
- Configure `GEMINI_API_KEY` and optional `ELEVENLABS_API_KEY` in Vercel Project Environment Variables (never `VITE_*`).
- **Lockfile note:** Both `pnpm-lock.yaml` and `package-lock.json` exist; keep only one lockfile before deploying.
