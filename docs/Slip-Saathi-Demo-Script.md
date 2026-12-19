# Slip Saathi — Live Demo & Presentation Script (EN + TE)

**Target Time:** 4–5 Minutes | **Mode:** 100% Local-First (`http://localhost:8443/`)  
**Pre-Demo Setup (30 seconds before going on stage):**
1. Run in PowerShell:
   ```powershell
   cd C:\Users\rakes\slip\Slip_Saathi_VoiceHelpDesk-main
   npm.cmd run dev
   ```
2. Open **two browser tabs** side-by-side (do one **`Ctrl + Shift + R`** hard refresh first):
   - **Tab 1 (Customer App):** `http://localhost:8443/`
   - **Tab 2 (Staff / Admin Portal):** `http://localhost:8443/admin` (sign in using **Demo Credentials (Local Sandbox)** → `submgr.office1` for Tier 2 approvals; keep `officer.counter1` / `manager.admin` handy for Maker-Checker & SHA-256 Audit Verify).
3. Inside **Ask Buddy**, set your preferred spoken pill (`Auto` / `EN` / `తెలుగు` / `हिन्दी`) and leave **Voice** on **Local** (or **ElevenLabs AI** if `.env.local` has a key configured). Never display API keys on screen.

---

## 0:00 – 0:40 | Opening Hook

**English:**
> "Good morning judges. Millions of elders and rural citizens still lose dignity—and privacy—just trying to fill a simple English bank slip. They depend on strangers, print full account numbers at local xerox shops, and get stuck when cloud apps fail on slow village internet.
> Meet **Slip Saathi**—a **100% local-first multilingual voice banking help desk** in English, Hindi, and Telugu. No Java backend, no database server, no Docker—everything runs directly in the browser with honest *Local Demo Mode* labeling."

**Telugu (తెలుగు):**
> "నమస్కారం జడ్జెస్ గారు. గ్రామీణ ప్రాంతాల్లో వృద్ధులు ఒక సాధారణ బ్యాంకు స్లిప్ నింపడానికే ఇతరులపై ఆధారపడాల్సి వస్తోంది. జెరాక్స్ షాపులో పూర్తి ఖాతా నంబర్లు బయటపడతాయి. దీనికి పరిష్కారంగా మేము **Slip Saathi** తయారు చేసాము—తెలుగు, హిందీ, ఇంగ్లీష్‌లలో మాట్లాడి ఫారమ్ నింపే **100% లోకల్-ఫస్ట్** బ్యాంకింగ్ అసిస్టెంట్."

---

## 0:40 – 1:35 | Ask Buddy AI — Multilingual Pills, Auto AI Mic, EXPLAIN-First & Privacy Shield (Tab 1)

**Action:** Click the floating **`Ask Buddy`** button (bottom-right).
1. **Point out the 1-tap Mic Language Pill Row:** `Auto` (consent-gated Gemini `/api/transcribe`, max 12 s) | `EN` (`en-IN`) | `తెలుగు` (`te-IN`) | `हिन्दी` (`hi-IN`). Mention that Slip Saathi **never** silently downgrades Telugu/Hindi to English or feeds Telugu script into an English OS voice (`NO_OS_VOICE` guard).
2. **Type or speak:** `ఫిక్స్‌డ్ డిపాజిట్ అంటే ఏమిటి?` (even while UI is in English!)
   - Auto-detects Telugu script and returns **`intent: "EXPLAIN"`** in clear everyday Telugu *first*, with the optional wrapped button **`Start FD Request (Needs Permission)`**.
   - On replay, **detected `replyLang: "te"`** is passed to TTS so ElevenLabs speaks Telugu (`language_code: "te"`), with **0 extra credits** on replay via client Blob LRU cache (40 entries) + server LRU cache (60 entries).
3. **Senior Bank-Visit Checklist:** Type `నేను వృద్ధుడిని, బ్యాంకుకు ఏమేం తీసుకురావాలి?`
   - Covers Passbook, ID / PAN (≥ ₹50,000), QR page (do not fold), and **"ఇంట్లో సంతకం చేయవద్దు"**.
4. **Live Privacy Block (WOW!):** Type `my otp is 123456`
   - Instant red **`SAFETY_ALERT`** triggered **locally before any API call**! Zero OTP/PIN/CVV ever reaches Gemini or ElevenLabs, and the **Privacy / OTP Safety Blocks** counter in `/admin` increments live.

---

## 1:35 – 2:15 | Demo "Simulate Village Offline Mode" + `A+` Elderly Accessibility

**Action:**
1. Toggle **`Village Offline`** inside Buddy Drawer (or **`Offline Demo`** in the bottom Utility Bar).
   - Amber top banner appears: **`Offline Village Mode Active — Using Local AI & Cached Audio`**.
   - Badge flips to **`Buddy: Offline Local (Simulated)`**—ask `Withdraw 80000` → auto-upgrades to **`withdraw_high`** (`Needs Permission`) with **zero network calls**!
2. Toggle Village Offline back off.
3. Click **`A+`** in the bottom Utility Bar.
   - Applies `.slip-saathi-hc`: **`118%` larger text, crisp high-contrast black/white borders, ≥48 px tap targets**, safe at 360 px mobile width.

---

## 2:15 – 3:05 | Two-Tier Permission Engine + Live 2-Tab Sync (Tab 1 ↔ Tab 2)

**Action:**
1. In **Tab 1**, submit a Tier 2 **`fd`** or **`withdraw_high`** (`₹80,000`) permission request from `Forms & Services`.
2. Switch to **Tab 2 (`/admin`, signed in as `submgr.office1`)** → **`Permissions`** tab → notice the request appeared **instantly via `BroadcastChannel("slip-saathi-sync")` (zero backend!)**.
3. Click **`Approve`**.
4. Switch back to **Tab 1 → `My Requests & Slips`**:
   - Instant green toast: **`Permission Approved — Tap to Continue Slip`** with 48-hour countdown & approval code!
5. Click **`Voice Fill Form →`** and mention the **185 verified offline MP3 clips** (`en`: 64, `hi`: 61, `te`: 60) and repaired mic startup across EN/HI/TE.

---

## 3:05 – 3:55 | A5 Xerox-Safe Print Slip, Note Calculator & Family Checklist

**Action:** On the post-fill Slip Preview screen:
1. Expand **`Cash Note Count (Optional)`** → enter `₹500 × 10`, `₹200 × 5`, `Coins ₹50` → show auto-sum, mismatch alert, and 1-tap **`Use Sum as Amount`**.
2. Click **`Have ₹2,000 note?`** → show withdrawn-currency guidance warning.
3. Point out the **A5 Print Preview**:
   - **`QR-Masked Xerox Safe`** shield badge (default masks `XXXX XXXX 4521`).
   - Opaque verification QR encodes **`SLIPSAATHI:T:<token>`** only (**0 raw account/ID digits**).
   - Dotted cut/fold line separating Counterfoil and Bank Slip.
   - Red-bordered **Wet Signature / Thumbprint Box**: **`DO NOT SIGN AT HOME — Sign only in front of Bank Officer`** (EN/TE/HI).
4. Click **`Copy Family Checklist`** → paste briefly to prove **zero 8+ digit account/phone numbers** appear.

---

## 3:55 – 4:35 | Staff Portal Integrity, Maker-Checker & SHA-256 Audit Chain (Tab 2)

**Action:** Switch to **Tab 2 (`/admin`)**:
1. Point out the **`Live Session Metrics (Local Demo)`** strip: real tickets created, Tier 2 escalations caught, privacy/OTP blocks triggered, and **`0` raw digits stored in QR**.
2. Mention **True Maker-Checker (`403`)**: approver cannot settle their own ticket—`officer.counter1` must pay out.
3. Mention **Duplicate KYC Fix (`409`)** and **Double-Entry Paired Ledger** (`BRANCH_CASH_VAULT`, `FD_LIABILITY`, `CUSTOMER_OPENING`).
4. Log in as `manager.admin` → **`Audit Logs`** → click **`Verify Hash Chain`** → show green **`SHA-256 Audit Chain INTACT`** banner.

---

## 4:35 – 5:00 | Closing Line

**English:**
> "With **174/174 automated tests passing**, **185/185 verified offline MP3 clips**, **0 leftover old-brand references**, a **175.75 kB main bundle**, and **zero hardcoded secrets**, Slip Saathi runs completely locally today—and its pure Web Fetch handlers deploy straight to Vercel tomorrow. Thank you—we welcome your questions!"

---

## Judge Q&A Cheat Sheet

| Question | Crisp, Honest Answer |
| :--- | :--- |
| **Is this connected to a real bank / SMS?** | No—explicitly labeled **Local Demo Mode (On-Device)** with `IndexedDB` (`slip-saathi-local-db`), simulated SMS inbox, and seeded *Grameen Sahakari Bank* accounts. Adapter interfaces (`SmsGateway`, `SpeechProvider`, `api.ts`) stay cleanly isolated for future CBS/DLT/Bhashini integration. |
| **How does speaking in Telugu work reliably?** | Two paths: (1) 1-tap `తెలుగు` pill sets `recognition.lang = "te-IN"`, never silently downgrades to English, and prefers Telugu script alternatives; (2) `Auto` pill uses consent-gated `MediaRecorder` → `POST /api/transcribe` (Gemini audio STT, ≤1.5 MB / 12 s) to auto-detect Telugu, Hindi, or English. |
| **Why didn't Telugu TTS speak on a PC without Telugu voices?** | Slip Saathi explicitly **blocks feeding Telugu script into an English OS voice** (`NO_OS_VOICE` guard) so it never garbles words. Turning on the opt-in **ElevenLabs AI** toggle speaks native Telugu via `eleven_v4_turbo` (with 1-time `eleven_v4` retry) and `language_code: "te"`. |
| **Are API keys exposed in the browser?** | Never. Zero `VITE_GEMINI_API_KEY` or `VITE_ELEVENLABS_API_KEY` variables exist. Keys load strictly Node-side; verified by a non-printing secret scan across `src/`, `shared/`, `api/`, and `dist/`. |
| **What if ElevenLabs or Gemini quota runs out?** | `ttsHandler.ts` maps upstream `400`/`401`/`402`/`403`/`429`/`5xx` silently to `503` (zero secret leakage) → local voice/text fallback. `buddyHandler.ts` retries `gemini-3.8-flash` once → `localBuddy.ts`. |
| **How do replays save ElevenLabs credits?** | Server LRU cache (60 entries) + client Blob LRU cache (40 entries) make every Replay cost **0 extra credits**, and `AbortController` cancels prior fetches on barge-in (stays under Free-tier 2-concurrent limit). |
| **Can we test the microphone on a real Android phone?** | Yes: `adb reverse tcp:8443 tcp:8443`, then open `http://127.0.0.1:8443/` in Android Chrome (counts as a secure context). |
