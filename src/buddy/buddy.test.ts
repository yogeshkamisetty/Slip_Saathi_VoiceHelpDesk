import { afterEach, describe, expect, it, vi } from "vitest";
import {
  handleBuddyRequest,
  redactLongDigitRunsPreserveAmounts,
} from "../../shared/buddyHandler";
import { __clearTtsCacheForTests, handleTtsRequest } from "../../shared/ttsHandler";
import { createVoiceOutput } from "../speech/output";
import { askSlipSaathiBuddy } from "./buddyRouter";
import { FORM_ACTION_LABELS, runLocalBuddy } from "./localBuddy";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

function makeRequest(body: unknown): Request {
  return new Request("http://127.0.0.1:8443/api/buddy", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("shared/buddyHandler.ts", () => {
  it("short-circuits PIN/OTP/CVV/Hindi/Telugu secrets with SAFETY_ALERT without calling Gemini", async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    for (const secret of [
      "my otp is 123456",
      "atm pin 4321",
      "cvv number 999",
      "मेरा पिन 1234 है",
      "నా ఓటీపీ 555666",
    ]) {
      const res = await handleBuddyRequest(makeRequest({ text: secret, lang: "en" }), {
        GEMINI_API_KEY: "test-key",
      });
      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      const json = (await res.json()) as { intent: string; safetyAlert: boolean; source: string };
      expect(json.intent).toBe("SAFETY_ALERT");
      expect(json.safetyAlert).toBe(true);
      expect(json.source).toBe("safety-guard");
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("redacts 8+ digit account/mobile runs while preserving currency amounts", () => {
    const redacted = redactLongDigitRunsPreserveAmounts(
      "Withdraw 80,000 or 5000 or 1.5 lakh from account 123456784521 and mobile 9848011223",
    );
    expect(redacted).toContain("80,000");
    expect(redacted).toContain("5000");
    expect(redacted).toContain("1.5 lakh");
    expect(redacted).not.toContain("123456784521");
    expect(redacted).not.toContain("9848011223");
    expect(redacted).toContain("[REDACTED_NUMBER]");
  });

  it("rejects empty or >600-character messages with 400", async () => {
    const emptyRes = await handleBuddyRequest(makeRequest({ text: "   ", lang: "en" }), {
      GEMINI_API_KEY: "test-key",
    });
    expect(emptyRes.status).toBe(400);

    const longRes = await handleBuddyRequest(
      makeRequest({ text: "a".repeat(601), lang: "en" }),
      { GEMINI_API_KEY: "test-key" },
    );
    expect(longRes.status).toBe(400);
  });

  it("returns 503 KEY_NOT_SET when GEMINI_API_KEY is blank", async () => {
    const res = await handleBuddyRequest(makeRequest({ text: "deposit 5000", lang: "en" }), {
      GEMINI_API_KEY: "",
    });
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ fallback: true, reason: "KEY_NOT_SET" });
  });

  it("calls Gemini with x-goog-api-key header, no deprecated sampling params, trimmed history ending in user, auto-upgrades withdraw>50000, and strips unknown form codes", async () => {
    const captured: {
      url: string;
      headers: Record<string, string>;
      body: {
        contents: Array<{ role: string; parts: Array<{ text: string }> }>;
        generationConfig: Record<string, unknown>;
      } | null;
    } = {
      url: "",
      headers: {},
      body: null,
    };

    globalThis.fetch = vi.fn().mockImplementation(async (url: string, init: RequestInit) => {
      captured.url = url;
      captured.headers = init.headers as Record<string, string>;
      captured.body = JSON.parse(String(init.body));
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      intent: "FILL_FORM",
                      reply: "High withdrawal needs manager approval.",
                      suggestedFormCode: "withdraw",
                      requiresPermission: false,
                      safetyAlert: false,
                      extracted: { amount: 80000 },
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const history = Array.from({ length: 10 }, (_, idx) => ({
      role: (idx % 2 === 0 ? "user" : "model") as "user" | "model",
      text: `turn ${idx}`,
    }));

    const res = await handleBuddyRequest(
      makeRequest({ text: "Withdraw 80,000", lang: "en", history }),
      { GEMINI_API_KEY: "secret-key-123" },
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(captured.url).not.toContain("secret-key-123");
    expect(captured.headers["x-goog-api-key"]).toBe("secret-key-123");
    expect(captured.url).toContain("gemini-3.5-flash-lite:generateContent");

    // Critical: deprecated Gemini 3.5+ parameters MUST be omitted
    expect(captured.body).not.toBeNull();
    expect(captured.body!.generationConfig).not.toHaveProperty("temperature");
    expect(captured.body!.generationConfig).not.toHaveProperty("top_p");
    expect(captured.body!.generationConfig).not.toHaveProperty("top_k");

    // History trimmed to last 6 (+ current user = 7 max) and last turn ALWAYS user
    expect(captured.body!.contents.length).toBeLessThanOrEqual(7);
    expect(captured.body!.contents[0].role).toBe("user");
    expect(captured.body!.contents[captured.body!.contents.length - 1].role).toBe("user");

    const data = (await res.json()) as {
      suggestedFormCode?: string;
      requiresPermission: boolean;
      source: string;
    };
    expect(data.suggestedFormCode).toBe("withdraw_high");
    expect(data.requiresPermission).toBe(true);
    expect(data.source).toBe("gemini");

    // Now test stripping unknown suggestedFormCode
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      intent: "FILL_FORM",
                      reply: "Try this form.",
                      suggestedFormCode: "hack_wire_transfer",
                      requiresPermission: false,
                      safetyAlert: false,
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    ) as unknown as typeof fetch;

    const strippedRes = await handleBuddyRequest(makeRequest({ text: "help", lang: "en" }), {
      GEMINI_API_KEY: "secret-key-123",
    });
    const strippedData = (await strippedRes.json()) as { suggestedFormCode?: string };
    expect(strippedData.suggestedFormCode).toBeUndefined();
  });

  it("retries once with gemini-3.8-flash on HTTP 429 or 503", async () => {
    const calledUrls: string[] = [];
    globalThis.fetch = vi.fn().mockImplementation(async (url: string) => {
      calledUrls.push(url);
      if (calledUrls.length === 1) {
        return new Response("busy", { status: 429 });
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      intent: "FAQ",
                      reply: "PAN card is needed for ₹50,000+ cash deposits.",
                      requiresPermission: false,
                      safetyAlert: false,
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const res = await handleBuddyRequest(makeRequest({ text: "PAN rule?", lang: "en" }), {
      GEMINI_API_KEY: "secret-key-123",
    });
    expect(res.status).toBe(200);
    expect(calledUrls.length).toBe(2);
    expect(calledUrls[0]).toContain("gemini-3.5-flash-lite");
    expect(calledUrls[1]).toContain("gemini-3.8-flash");
  });
});

describe("src/buddy/buddyRouter.ts & localBuddy.ts", () => {
  it("falls back silently to localBuddy on 503, 429, 404, and network errors", async () => {
    for (const status of [503, 429, 404]) {
      globalThis.fetch = vi.fn().mockResolvedValue(new Response("{}", { status })) as unknown as typeof fetch;
      const res = await askSlipSaathiBuddy({ text: "withdraw 80,000", lang: "en" });
      expect(res.source).toBe("local-buddy");
      expect(res.suggestedFormCode).toBe("withdraw_high");
      expect(res.requiresPermission).toBe(true);
    }

    globalThis.fetch = vi.fn().mockRejectedValue(new Error("offline")) as unknown as typeof fetch;
    const offlineRes = await askSlipSaathiBuddy({ text: "deposit 5000", lang: "en" });
    expect(offlineRes.source).toBe("local-buddy");
    expect(offlineRes.suggestedFormCode).toBe("deposit");
    expect(offlineRes.extracted?.amount).toBe(5000);
  });

  it("handles Telugu/Tenglish and Hindi/Hinglish intents offline", () => {
    const te = runLocalBuddy({ text: "డబ్బులు 80000 డ్రా చేయాలి", lang: "te" });
    expect(te.suggestedFormCode).toBe("withdraw_high");
    expect(te.requiresPermission).toBe(true);

    const hi = runLocalBuddy({ text: "मुझे 2 साल की FD करवानी है 1.5 lakh", lang: "hi" });
    expect(hi.suggestedFormCode).toBe("fd");
    expect(hi.requiresPermission).toBe(true);
    expect(hi.extracted?.amount).toBe(150000);
    expect(hi.extracted?.tenure).toBe("2 Years");
  });

  it("auto-detects Telugu script and returns EXPLAIN intent even when UI lang is 'en'", () => {
    const res = runLocalBuddy({ text: "ఫిక్స్‌డ్ డిపాజిట్ అంటే ఏమిటి?", lang: "en" });
    expect(res.intent).toBe("EXPLAIN");
    expect(res.replyLang).toBe("te");
    expect(res.reply).toContain("ఫిక్స్‌డ్ డిపాజిట్ (FD)");
    expect(res.reply).toContain("వడ్డీ");
    expect(res.suggestedFormCode).toBe("fd");
    expect(res.requiresPermission).toBe(true);
    expect(res.actionLabel).toBe("Start FD Request (Needs Permission)");
  });

  it("returns EXPLAIN for English FD question and NAVIGATE_FORM for Tenglish FD action request", () => {
    const explainEn = runLocalBuddy({ text: "What is a Fixed Deposit?", lang: "en" });
    expect(explainEn.intent).toBe("EXPLAIN");
    expect(explainEn.replyLang).toBe("en");
    expect(explainEn.reply).toContain("higher interest");
    expect(explainEn.actionLabel).toBe("Start FD Request (Needs Permission)");

    const actionTe = runLocalBuddy({ text: "naku 1 year FD kavali", lang: "en" });
    expect(actionTe.intent).toBe("NAVIGATE_FORM");
    expect(actionTe.replyLang).toBe("te");
    expect(actionTe.suggestedFormCode).toBe("fd");
    expect(actionTe.requiresPermission).toBe(true);
    expect(actionTe.extracted?.tenure).toBe("1 Year");
    expect(actionTe.actionLabel).toBe("Start FD Request (Needs Permission)");
  });

  it("ensures every actionLabel has balanced parentheses (no truncated labels)", () => {
    for (const [code, label] of Object.entries(FORM_ACTION_LABELS)) {
      const opens = (label.match(/\(/g) ?? []).length;
      const closes = (label.match(/\)/g) ?? []).length;
      expect(opens, `${code} label "${label}"`).toBe(closes);
      expect(label.endsWith("("), `${code} label "${label}"`).toBe(false);
    }
  });

  it("records safe non-secret fallbackReason codes on 503 KEY_NOT_SET, 429, and offline", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ fallback: true, reason: "KEY_NOT_SET" }), { status: 503 }),
    ) as unknown as typeof fetch;
    const keyRes = await askSlipSaathiBuddy({ text: "ఫిక్స్‌డ్ డిపాజిట్ అంటే ఏమిటి?", lang: "en" });
    expect(keyRes.source).toBe("local-buddy");
    expect(keyRes.fallbackReason).toBe("KEY_NOT_SET");
    expect(keyRes.intent).toBe("EXPLAIN");
    expect(keyRes.replyLang).toBe("te");

    globalThis.fetch = vi.fn().mockResolvedValue(new Response("{}", { status: 429 })) as unknown as typeof fetch;
    const rateRes = await askSlipSaathiBuddy({ text: "PAN rule?", lang: "en" });
    expect(rateRes.fallbackReason).toBe("HTTP_429");

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ fallback: true, reason: "UPSTREAM_404", upstreamStatus: 404 }), {
        status: 503,
      }),
    ) as unknown as typeof fetch;
    const up404 = await askSlipSaathiBuddy({ text: "PAN rule?", lang: "en" });
    expect(up404.fallbackReason).toBe("UPSTREAM_404");
  });

  it("answers bank-visit checklist / documents FAQ in Telugu and English before NAVIGATE_FORM", () => {
    const te = runLocalBuddy({ text: "నేను వృద్ధుడిని, బ్యాంకుకు ఏమేం తీసుకురావాలి?", lang: "en" });
    expect(te.intent).toBe("EXPLAIN");
    expect(te.replyLang).toBe("te");
    expect(te.reply).toContain("పాస్‌బుక్");
    expect(te.reply).toContain("QR");
    expect(te.reply).toContain("ఇంట్లో సంతకం చేయవద్దు");
    expect(te.quickActions).toEqual(["Deposit Slip", "Withdrawal Slip", "QR Xerox Tips"]);

    const en = runLocalBuddy({ text: "What should I bring to the bank?", lang: "en" });
    expect(en.intent).toBe("EXPLAIN");
    expect(en.replyLang).toBe("en");
    expect(en.reply).toContain("Original passbook");
    expect(en.reply).toContain("Do not sign at home");
  });
});

function makeTtsRequest(body: unknown, method = "POST", contentType = "application/json"): Request {
  return new Request("http://127.0.0.1:8443/api/speak", {
    method,
    headers: { "Content-Type": contentType },
    body: method === "GET" ? undefined : JSON.stringify(body),
  });
}

describe("shared/ttsHandler.ts (ElevenLabs Free-Tier TTS)", () => {
  it("enforces POST-only, JSON content-type, 280-char cap, and sensitive keyword blocking", async () => {
    __clearTtsCacheForTests();
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    expect((await handleTtsRequest(makeTtsRequest({}, "GET"), { ELEVENLABS_API_KEY: "k" })).status).toBe(405);
    expect((await handleTtsRequest(makeTtsRequest({}, "POST", "text/plain"), { ELEVENLABS_API_KEY: "k" })).status).toBe(415);
    expect((await handleTtsRequest(makeTtsRequest({ text: "Your OTP is 1234", lang: "en" }), { ELEVENLABS_API_KEY: "k" })).status).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("returns 503 KEY_NOT_SET when ELEVENLABS_API_KEY is missing", async () => {
    __clearTtsCacheForTests();
    const res = await handleTtsRequest(makeTtsRequest({ text: "Hello", lang: "en" }), {
      ELEVENLABS_API_KEY: "",
    });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ fallback: true, reason: "KEY_NOT_SET" });
  });

  it("calls ElevenLabs once, caches repeats, and hides upstream error/quota details", async () => {
    __clearTtsCacheForTests();
    const fakeMp3 = new Uint8Array([0x49, 0x44, 0x33, 0x03]);
    let capturedHeaders: Record<string, string> = {};
    const fetchMock = vi.fn().mockImplementation(async (_url: string, init: RequestInit) => {
      capturedHeaders = init.headers as Record<string, string>;
      return new Response(fakeMp3, {
        status: 200,
        headers: { "Content-Type": "audio/mpeg" },
      });
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const r1 = await handleTtsRequest(makeTtsRequest({ text: "Welcome to Slip Saathi", lang: "te" }), {
      ELEVENLABS_API_KEY: "el-test-secret",
    });
    expect(r1.status).toBe(200);
    expect(r1.headers.get("Content-Type")).toBe("audio/mpeg");
    expect(r1.headers.get("Cache-Control")).toBe("private, max-age=3600");
    expect(capturedHeaders["xi-api-key"]).toBe("el-test-secret");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Repeat identical phrase -> served from in-memory LRU cache (0 extra credits!)
    const r2 = await handleTtsRequest(makeTtsRequest({ text: "Welcome to Slip Saathi", lang: "te" }), {
      ELEVENLABS_API_KEY: "el-test-secret",
    });
    expect(r2.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Upstream quota_exceeded (400) / 401 / 429 -> silent 503 with zero secret leakage
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response('{"detail":"quota_exceeded for el-test-secret"}', { status: 400 }),
    ) as unknown as typeof fetch;
    const r3 = await handleTtsRequest(makeTtsRequest({ text: "Different phrase", lang: "hi" }), {
      ELEVENLABS_API_KEY: "el-test-secret",
    });
    expect(r3.status).toBe(503);
    const bodyText = await r3.text();
    expect(bodyText).not.toContain("el-test-secret");
    expect(JSON.parse(bodyText)).toEqual({
      fallback: true,
      reason: "UPSTREAM_400",
      upstreamStatus: 400,
    });
  });
});

describe("speakBuddyReply() client Blob cache & fallback", () => {
  it("caches returned audio Blob on replay and falls back cleanly to browser voice on 503", async () => {
    const playBlob = vi.fn().mockResolvedValue(true);
    const speakBrowser = vi.fn().mockResolvedValue(true);
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { "Content-Type": "audio/mpeg" },
      }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const out = createVoiceOutput({}, { playBlob, speakWithBrowserVoice: speakBrowser, hasBrowserVoiceForLang: () => true });
    out.unlock();

    const first = await out.speakBuddyReply("en", "Deposit is a direct form.", { useElevenLabs: true });
    expect(first).toEqual({ played: true, provider: "elevenlabs" });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Replay uses client Blob cache -> 0 extra /api/speak fetches!
    const replay = await out.speakBuddyReply("en", "Deposit is a direct form.", { useElevenLabs: true });
    expect(replay).toEqual({ played: true, provider: "elevenlabs" });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // On 503 -> smooth fallback to browser speechSynthesis
    globalThis.fetch = vi.fn().mockResolvedValue(new Response("{}", { status: 503 })) as unknown as typeof fetch;
    const fb = await out.speakBuddyReply("en", "New reply text", { useElevenLabs: true });
    expect(fb).toEqual({ played: true, provider: "browser" });
    expect(speakBrowser).toHaveBeenCalled();
  });
});
