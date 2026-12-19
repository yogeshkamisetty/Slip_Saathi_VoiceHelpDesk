import { detectMessageLang } from "../../shared/buddyHandler";
import { isSimulatedOffline } from "../data/offlineMode";
import { recordPrivacySafetyBlock } from "../data/safetyMetrics";
import { runLocalBuddy } from "./localBuddy";
import { scrubBuddyInput } from "./privacyScrubber";
import type { BuddyHistoryTurn, BuddyLang, BuddyResponsePayload } from "./types";

const BUDDY_TIMEOUT_MS = 10_000;

const SAFETY_REPLIES: Record<BuddyLang, string> = {
  en: "Please STOP — never share your ATM PIN, OTP, CVV, MPIN, or password. Slip Saathi never asks for them.",
  hi: "कृपया रुकिए — अपना ATM पिन, ओटीपी, CVV, MPIN या पासवर्ड कभी किसी को न बताएँ।",
  te: "దయచేసి ఆగండి — మీ ATM పిన్, ఓటీపీ, CVV, MPIN లేదా పాస్‌వర్డ్ ఎవరికీ చెప్పకండి.",
};

export interface AskBuddyParams {
  text: string;
  lang: BuddyLang;
  currentStep?: string;
  activeForm?: string;
  history?: BuddyHistoryTurn[];
  endpoint?: string;
  timeoutMs?: number;
}

function logSafeFallback(reason: string): void {
  if (typeof console !== "undefined" && typeof console.info === "function") {
    console.info(`[SlipSaathi Buddy] offline fallback (${reason})`);
  }
}

/**
 * Hybrid AI Buddy router:
 * 1) Auto-detects message script/language (Telugu/Hindi/English).
 * 2) Runs client-side privacy scrubber first (never sends PIN/OTP/CVV/MPIN/password).
 * 3) Calls `POST /api/buddy` with a 10s AbortController timeout.
 * 4) Silently falls back to 100% offline `localBuddy.ts` on 503, 429, 404, timeout, or bad JSON,
 *    recording only a safe non-secret reason code (`KEY_NOT_SET`, `HTTP_429`, `TIMEOUT`, etc.).
 */
export async function askSlipSaathiBuddy(params: AskBuddyParams): Promise<BuddyResponsePayload> {
  const {
    text,
    lang: uiLang,
    currentStep,
    activeForm,
    history = [],
    endpoint = "/api/buddy",
    timeoutMs = BUDDY_TIMEOUT_MS,
  } = params;

  const { sensitive, sanitized } = scrubBuddyInput(text);
  const detectedLang = detectMessageLang(sanitized, uiLang);

  if (sensitive) {
    recordPrivacySafetyBlock();
    return {
      intent: "SAFETY_ALERT",
      reply: SAFETY_REPLIES[detectedLang],
      replyLang: detectedLang,
      requiresPermission: false,
      safetyAlert: true,
      source: "safety-guard",
    };
  }

  // Demo "Simulate Village Offline Mode": short-circuit directly to localBuddy.ts without firing fetch
  if (isSimulatedOffline()) {
    return {
      ...runLocalBuddy({ text: sanitized, lang: detectedLang, currentStep, activeForm }),
      fallbackReason: "SIMULATED_OFFLINE",
    };
  }

  const trimmedHistory = history.slice(-6).map((h) => ({
    role: h.role,
    text: scrubBuddyInput(h.text).sanitized,
  }));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const fallbackWith = (reason: string): BuddyResponsePayload => {
    logSafeFallback(reason);
    return {
      ...runLocalBuddy({ text: sanitized, lang: detectedLang, currentStep, activeForm }),
      fallbackReason: reason,
    };
  };

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: sanitized,
        lang: detectedLang,
        currentStep,
        activeForm,
        history: trimmedHistory,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      let reason = `HTTP_${res.status}`;
      try {
        const errPayload = (await res.json()) as { reason?: unknown; upstreamStatus?: unknown };
        if (
          typeof errPayload?.reason === "string" &&
          /^(KEY_NOT_SET|UPSTREAM_\d{3}|TIMEOUT|BAD_JSON)$/.test(errPayload.reason)
        ) {
          reason = errPayload.reason;
        }
      } catch {
        // Keep HTTP_<status>
      }
      return fallbackWith(reason);
    }

    let data: Partial<BuddyResponsePayload> & { fallback?: boolean; reason?: string };
    try {
      data = (await res.json()) as Partial<BuddyResponsePayload> & {
        fallback?: boolean;
        reason?: string;
      };
    } catch {
      return fallbackWith("BAD_JSON");
    }

    if (data.fallback || !data.reply) {
      return fallbackWith(data.reason === "KEY_NOT_SET" ? "KEY_NOT_SET" : "BAD_JSON");
    }

    return {
      intent: data.intent ?? "CLARIFY",
      reply: data.reply,
      replyLang: data.replyLang ?? detectedLang,
      suggestedFormCode: data.suggestedFormCode,
      actionLabel: data.actionLabel,
      requiresPermission: Boolean(data.requiresPermission),
      safetyAlert: Boolean(data.safetyAlert),
      extracted: data.extracted,
      quickActions: data.quickActions,
      source: data.source ?? "gemini",
      model: data.model,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return fallbackWith(isAbort ? "TIMEOUT" : "OFFLINE");
  } finally {
    clearTimeout(timer);
  }
}
