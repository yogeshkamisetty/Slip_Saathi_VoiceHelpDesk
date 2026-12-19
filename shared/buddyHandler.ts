/**
 * Shared Slip Saathi Buddy handler using pure Web Fetch API types (zero Node-only imports).
 * Reused verbatim by:
 *  1) Vite local dev middleware (`vite.config.ts` -> `POST /api/buddy`)
 *  2) Vercel Serverless / Edge route (`api/buddy.ts` -> `POST`)
 */

export type BuddyLang = "en" | "hi" | "te";

export type BuddyFormCode =
  | "deposit"
  | "withdraw"
  | "withdraw_high"
  | "help"
  | "token"
  | "cheque_deposit"
  | "fd"
  | "address"
  | "new_account"
  | "cheque_book"
  | "nominee";

export const DIRECT_FORM_CODES: readonly BuddyFormCode[] = [
  "deposit",
  "withdraw",
  "help",
  "token",
  "cheque_deposit",
];

export const APPROVAL_FORM_CODES: readonly BuddyFormCode[] = [
  "withdraw_high",
  "fd",
  "address",
  "new_account",
  "cheque_book",
  "nominee",
];

export const ALL_VALID_FORM_CODES: ReadonlySet<string> = new Set<string>([
  ...DIRECT_FORM_CODES,
  ...APPROVAL_FORM_CODES,
]);

export interface BuddyHistoryTurn {
  role: "user" | "model";
  text: string;
}

export interface BuddyRequestBody {
  text: string;
  lang: BuddyLang;
  currentStep?: string;
  activeForm?: string;
  history?: BuddyHistoryTurn[];
}

export interface BuddyExtractedFields {
  amount?: number;
  tenure?: string;
  address?: string;
}

export type BuddyIntent =
  | "EXPLAIN"
  | "NAVIGATE_FORM"
  | "FILL_FORM"
  | "NAVIGATE"
  | "FAQ"
  | "PERMISSION_INFO"
  | "SAFETY_ALERT"
  | "CLARIFY";

export interface BuddyResponsePayload {
  intent: BuddyIntent;
  reply: string;
  replyLang?: BuddyLang;
  suggestedFormCode?: BuddyFormCode;
  actionLabel?: string;
  requiresPermission: boolean;
  safetyAlert: boolean;
  extracted?: BuddyExtractedFields;
  quickActions?: string[];
  source: "gemini" | "safety-guard" | "local-buddy";
  fallbackReason?: string;
  model?: string;
}

/**
 * Auto-detects the reply language from incoming message script or romanized cues.
 * Falls back to the UI's currently selected language.
 */
export function detectMessageLang(text: string, fallbackLang: BuddyLang = "en"): BuddyLang {
  if (/[\u0C00-\u0C7F]/.test(text)) return "te";
  if (/[\u0900-\u097F]/.test(text)) return "hi";

  const lower = text.toLowerCase();
  if (
    /\b(ante\s+enti|ante\s+emit|ante|cheyali|kavali|kavala|enduku|ela|naku|naaku|cheppu|enti|velu|veseyali|teeyali|theeyali|teeskovali|chirunama|kotha\s+khata)\b/.test(
      lower,
    )
  ) {
    return "te";
  }
  if (
    /\b(kya\s+hai|chahiye|kaise|kyun|kyu|samjhao|mujhe|batao|karna|karwana|nikalna|nikalwana|jama\s+kar|naya\s+khata|pata\s+badal)\b/.test(
      lower,
    )
  ) {
    return "hi";
  }
  return fallbackLang;
}

export interface BuddyHandlerEnv {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
}

const DEFAULT_PRIMARY_MODEL = "gemini-3.5-flash-lite";
const FALLBACK_MODEL = "gemini-3.8-flash";
const GEMINI_TIMEOUT_MS = 7_000;
const HIGH_VALUE_THRESHOLD = 50_000;
const MAX_INPUT_CHARS = 600;
const MAX_HISTORY_TURNS = 6;

import {
  isSensitiveBuddyText,
  redactLongDigitRunsPreserveAmounts,
} from "./privacyScrubber.ts";

export { isSensitiveBuddyText, redactLongDigitRunsPreserveAmounts };

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function buildSystemInstruction(lang: BuddyLang, currentStep?: string, activeForm?: string): string {
  const langName = lang === "hi" ? "Hindi (simple Devanagari)" : lang === "te" ? "Telugu (simple Telugu script)" : "simple Indian English";
  return [
    "You are Slip Saathi Buddy, a warm, patient rural banking voice assistant for Grameen Sahakari Bank (Local Demo Mode).",
    `Always respond in ${langName} using short, clear, plain sentences suitable for senior citizens and first-time bank visitors.`,
    "Exact Slip Saathi form catalog:",
    "- DIRECT (no prior bank approval needed):",
    "  * deposit (Cash Deposit Slip; remind about PAN / Form 60 if amount >= ₹50,000)",
    "  * withdraw (Standard Cash Withdrawal <= ₹50,000; linked accounts still need demo OTP)",
    "  * help (Counter assistance / passbook printing / general enquiry)",
    "  * token (Counter queue token)",
    "  * cheque_deposit (Draft cheque deposit slip)",
    "- APPROVAL_REQUIRED (must request Bank Manager / Sub-Manager permission BEFORE filling):",
    "  * withdraw_high (High-Value Cash Withdrawal > ₹50,000)",
    "  * fd (Fixed Deposit booking / closure)",
    "  * address (Address / KYC / mobile update)",
    "  * new_account (New account opening with KYC)",
    "  * cheque_book (Cheque book request)",
    "  * nominee (Nominee update request)",
    "Rules:",
    "- If the user wants to withdraw more than ₹50,000, ALWAYS use suggestedFormCode='withdraw_high' and requiresPermission=true.",
    "- Never ask for or accept ATM PIN, OTP, CVV, MPIN, or passwords.",
    "- Never claim real core banking execution or live SMS delivery; this app runs in Local Demo Mode.",
    "- If user asks a mid-form question, answer kindly without telling them to restart or lose entered details.",
    currentStep ? `Current wizard step: ${currentStep}.` : "",
    activeForm ? `Current active form: ${activeForm}.` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

const BUDDY_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    intent: {
      type: "STRING",
      enum: [
        "EXPLAIN",
        "NAVIGATE_FORM",
        "FILL_FORM",
        "NAVIGATE",
        "FAQ",
        "PERMISSION_INFO",
        "SAFETY_ALERT",
        "CLARIFY",
      ],
    },
    reply: { type: "STRING" },
    suggestedFormCode: { type: "STRING" },
    actionLabel: { type: "STRING" },
    requiresPermission: { type: "BOOLEAN" },
    safetyAlert: { type: "BOOLEAN" },
    extracted: {
      type: "OBJECT",
      properties: {
        amount: { type: "NUMBER" },
        tenure: { type: "STRING" },
        address: { type: "STRING" },
      },
    },
    quickActions: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
  },
  required: ["intent", "reply", "requiresPermission", "safetyAlert"],
};

function sanitizeGeminiOutput(
  raw: Partial<BuddyResponsePayload>,
  modelUsed: string,
  replyLang: BuddyLang,
): BuddyResponsePayload {
  const validIntents = new Set<BuddyIntent>([
    "EXPLAIN",
    "NAVIGATE_FORM",
    "FILL_FORM",
    "NAVIGATE",
    "FAQ",
    "PERMISSION_INFO",
    "SAFETY_ALERT",
    "CLARIFY",
  ]);
  const intent: BuddyIntent =
    raw.intent && validIntents.has(raw.intent) ? raw.intent : "CLARIFY";

  let formCode: BuddyFormCode | undefined;
  if (typeof raw.suggestedFormCode === "string" && ALL_VALID_FORM_CODES.has(raw.suggestedFormCode)) {
    formCode = raw.suggestedFormCode as BuddyFormCode;
  }

  const extracted: BuddyExtractedFields = {};
  if (
    raw.extracted &&
    typeof raw.extracted.amount === "number" &&
    Number.isFinite(raw.extracted.amount) &&
    raw.extracted.amount > 0
  ) {
    extracted.amount = Math.round(raw.extracted.amount);
  }
  if (raw.extracted && typeof raw.extracted.tenure === "string" && raw.extracted.tenure.trim()) {
    extracted.tenure = raw.extracted.tenure.trim().slice(0, 40);
  }
  if (raw.extracted && typeof raw.extracted.address === "string" && raw.extracted.address.trim()) {
    extracted.address = redactLongDigitRunsPreserveAmounts(raw.extracted.address.trim()).slice(0, 200);
  }

  // Enforce Two-Tier rule: withdraw > ₹50,000 ALWAYS upgrades to withdraw_high
  let requiresPermission = Boolean(raw.requiresPermission);
  if (formCode === "withdraw" && extracted.amount && extracted.amount > HIGH_VALUE_THRESHOLD) {
    formCode = "withdraw_high";
    requiresPermission = true;
  }
  if (formCode && APPROVAL_FORM_CODES.includes(formCode)) {
    requiresPermission = true;
  }

  const quickActions = Array.isArray(raw.quickActions)
    ? raw.quickActions
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .slice(0, 4)
    : undefined;

  return {
    intent,
    reply:
      typeof raw.reply === "string" && raw.reply.trim().length > 0
        ? raw.reply.trim().slice(0, 700)
        : "I am here to help you fill your bank slip.",
    replyLang,
    suggestedFormCode: formCode,
    actionLabel:
      typeof raw.actionLabel === "string" && raw.actionLabel.trim().length > 0
        ? raw.actionLabel.trim().slice(0, 80)
        : undefined,
    requiresPermission,
    safetyAlert: Boolean(raw.safetyAlert) || intent === "SAFETY_ALERT",
    extracted: Object.keys(extracted).length > 0 ? extracted : undefined,
    quickActions,
    source: "gemini",
    model: modelUsed,
  };
}

function buildGeminiContents(history: BuddyHistoryTurn[], currentUserText: string) {
  const trimmed = history
    .filter(
      (turn): turn is BuddyHistoryTurn =>
        (turn?.role === "user" || turn?.role === "model") &&
        typeof turn.text === "string" &&
        turn.text.trim().length > 0,
    )
    .slice(-MAX_HISTORY_TURNS)
    .map((turn) => ({
      role: turn.role,
      parts: [{ text: redactLongDigitRunsPreserveAmounts(turn.text.trim()).slice(0, MAX_INPUT_CHARS) }],
    }));

  // Drop leading model turns so conversation always starts cleanly on a user turn
  while (trimmed.length > 0 && trimmed[0].role === "model") {
    trimmed.shift();
  }

  const contents = [
    ...trimmed,
    {
      role: "user" as const,
      parts: [{ text: currentUserText }],
    },
  ];

  // Final guarantee: last turn sent to Gemini is ALWAYS "user"
  while (contents.length > 0 && contents[contents.length - 1].role !== "user") {
    contents.pop();
  }
  return contents;
}

async function callGeminiOnce(params: {
  model: string;
  apiKey: string;
  systemInstruction: string;
  contents: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }>;
}): Promise<
  | { ok: true; payload: Partial<BuddyResponsePayload> }
  | { ok: false; status: number; reason: string; retryable: boolean }
> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(params.model)}:generateContent`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);

  try {
    // CRITICAL: NO temperature, top_p, or top_k in generationConfig (deprecated on Gemini 3.5+/3.6+)
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": params.apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: params.systemInstruction }],
        },
        contents: params.contents,
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: BUDDY_RESPONSE_SCHEMA,
        },
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        reason: `UPSTREAM_${res.status}`,
        retryable: res.status === 429 || res.status === 503,
      };
    }

    const data = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    if (!rawText) {
      return { ok: false, status: 502, reason: "BAD_JSON", retryable: true };
    }
    try {
      const parsed = JSON.parse(rawText) as Partial<BuddyResponsePayload>;
      return { ok: true, payload: parsed };
    } catch {
      return { ok: false, status: 502, reason: "BAD_JSON", retryable: true };
    }
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      status: isAbort ? 504 : 502,
      reason: isAbort ? "TIMEOUT" : "UPSTREAM_502",
      retryable: true,
    };
  } finally {
    clearTimeout(timer);
  }
}

const MAX_BODY_BYTES = 16_384;

const SAFETY_REPLIES: Record<BuddyLang, string> = {
  en: "Please STOP — never share your ATM PIN, OTP, CVV, MPIN, or password with anyone or say it aloud. Slip Saathi never needs those secrets.",
  hi: "कृपया रुकिए — अपना ATM पिन, ओटीपी (OTP), CVV, MPIN या पासवर्ड कभी किसी को न बताएँ और न ही बोलें। स्लिప్ साथी को इसकी आवश्यकता नहीं है।",
  te: "దయచేసి ఆగండి — మీ ATM పిన్, ఓటీపీ (OTP), CVV, MPIN లేదా పాస్‌వర్డ్ ఎవరికీ చెప్పకండి, ఇక్కడ కూడా మాట్లాడకండి. స్లిప్ సాథీ‌కు అవి అవసరం లేదు.",
};

export async function handleBuddyRequest(
  request: Request,
  env: BuddyHandlerEnv,
): Promise<Response> {
  if (request.method !== "POST") {
    return jsonResponse({ error: "METHOD_NOT_ALLOWED" }, 405);
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return jsonResponse({ error: "UNSUPPORTED_MEDIA_TYPE" }, 415);
  }

  let rawBodyText: string;
  try {
    rawBodyText = await request.text();
  } catch {
    return jsonResponse({ error: "INVALID_BODY" }, 400);
  }
  if (new TextEncoder().encode(rawBodyText).byteLength > MAX_BODY_BYTES) {
    return jsonResponse({ error: "PAYLOAD_TOO_LARGE" }, 413);
  }

  let body: Partial<BuddyRequestBody>;
  try {
    body = JSON.parse(rawBodyText) as Partial<BuddyRequestBody>;
  } catch {
    return jsonResponse({ error: "INVALID_JSON" }, 400);
  }

  const rawText = typeof body.text === "string" ? body.text.trim() : "";
  if (!rawText) {
    return jsonResponse({ error: "EMPTY_TEXT", message: "Message text is required." }, 400);
  }
  if (rawText.length > MAX_INPUT_CHARS) {
    return jsonResponse(
      { error: "TEXT_TOO_LONG", message: `Message must be ${MAX_INPUT_CHARS} characters or fewer.` },
      400,
    );
  }

  const uiLang: BuddyLang =
    body.lang === "hi" || body.lang === "te" || body.lang === "en" ? body.lang : "en";
  // Auto-detect script/romanized language so Telugu/Hindi questions always get Telugu/Hindi replies
  const lang = detectMessageLang(rawText, uiLang);

  // Server/handler-side privacy guard: NEVER send PIN/OTP/CVV/MPIN/password to Gemini
  if (isSensitiveBuddyText(rawText)) {
    const safetyPayload: BuddyResponsePayload = {
      intent: "SAFETY_ALERT",
      reply: SAFETY_REPLIES[lang],
      replyLang: lang,
      requiresPermission: false,
      safetyAlert: true,
      source: "safety-guard",
    };
    return jsonResponse(safetyPayload, 200);
  }

  const apiKey = (env.GEMINI_API_KEY ?? "").trim();
  if (!apiKey) {
    return jsonResponse({ fallback: true, reason: "KEY_NOT_SET" }, 503);
  }

  const scrubbedText = redactLongDigitRunsPreserveAmounts(rawText);
  const history = Array.isArray(body.history) ? body.history : [];
  const contents = buildGeminiContents(history, scrubbedText);
  const systemInstruction = buildSystemInstruction(lang, body.currentStep, body.activeForm);

  const primaryModel = (env.GEMINI_MODEL ?? "").trim() || DEFAULT_PRIMARY_MODEL;
  let result = await callGeminiOnce({
    model: primaryModel,
    apiKey,
    systemInstruction,
    contents,
  });
  let modelUsed = primaryModel;

  if (!result.ok && result.retryable && primaryModel !== FALLBACK_MODEL) {
    result = await callGeminiOnce({
      model: FALLBACK_MODEL,
      apiKey,
      systemInstruction,
      contents,
    });
    modelUsed = FALLBACK_MODEL;
  }

  if (!result.ok) {
    return jsonResponse(
      {
        fallback: true,
        reason: result.reason,
        upstreamStatus: result.status,
      },
      result.status === 429 ? 429 : 503,
    );
  }

  const sanitized = sanitizeGeminiOutput(result.payload, modelUsed, lang);
  return jsonResponse(sanitized, 200);
}
