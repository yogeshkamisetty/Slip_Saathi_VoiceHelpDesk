import { afterEach, describe, expect, it, vi } from "vitest";
import { handleTranscribeRequest } from "../../shared/transcribeHandler";
import { __clearTtsCacheForTests, handleTtsRequest } from "../../shared/ttsHandler";
import {
  createBrowserSpeechEngine,
  resolveSpeechInputLocale,
  SpeechInputFailure,
  type BrowserSpeechRecognitionInstance,
} from "./input";
import { createVoiceOutput, prepareTextForTts, truncateForTts } from "./output";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

class FakeLocaleRecognition implements BrowserSpeechRecognitionInstance {
  static last: FakeLocaleRecognition | null = null;
  lang = "";
  continuous = false;
  interimResults = true;
  maxAlternatives = 3;
  onstart: (() => void) | null = null;
  onaudiostart: (() => void) | null = null;
  onspeechstart: (() => void) | null = null;
  onresult: BrowserSpeechRecognitionInstance["onresult"] = null;
  onerror: BrowserSpeechRecognitionInstance["onerror"] = null;
  onend: (() => void) | null = null;

  constructor() {
    FakeLocaleRecognition.last = this;
  }
  start(): void {
    this.onstart?.();
  }
  stop(): void {
    this.onend?.();
  }
  abort(): void {
    this.onend?.();
  }
}

describe("Multilingual STT (input.ts)", () => {
  it("maps en/te/hi to exact BCP-47 locales and never silently swaps te-IN to en-IN on language-not-supported", async () => {
    expect(resolveSpeechInputLocale("en", "free")).toBe("en-IN");
    expect(resolveSpeechInputLocale("te", "free")).toBe("te-IN");
    expect(resolveSpeechInputLocale("hi", "free")).toBe("hi-IN");

    let calls = 0;
    const engine = createBrowserSpeechEngine({
      isSecureContext: true,
      getConstructor: () => {
        calls += 1;
        return FakeLocaleRecognition;
      },
    });

    const p = engine.listen({ lang: "te", expect: "free" });
    await vi.waitFor(() => expect(FakeLocaleRecognition.last).not.toBeNull());
    expect(FakeLocaleRecognition.last!.lang).toBe("te-IN");

    FakeLocaleRecognition.last!.onerror?.({ error: "language-not-supported" });
    FakeLocaleRecognition.last!.onend?.();

    await expect(p).rejects.toMatchObject({
      code: "language-not-supported",
      messageKey: "ui.langNotSupported",
    });
    expect(calls).toBe(1);
    await expect(p).rejects.toBeInstanceOf(SpeechInputFailure);
  });

  it("prefers Telugu script candidate when maxAlternatives returns mixed scripts", async () => {
    const engine = createBrowserSpeechEngine({
      isSecureContext: true,
      getConstructor: () => FakeLocaleRecognition,
    });
    const p = engine.listen({ lang: "te", expect: "free" });
    await vi.waitFor(() => expect(FakeLocaleRecognition.last).not.toBeNull());
    FakeLocaleRecognition.last!.onresult?.({
      results: {
        length: 1,
        0: Object.assign(
          [
            { transcript: "fixed deposit", confidence: 0.9 },
            { transcript: "ఫిక్స్‌డ్ డిపాజిట్", confidence: 0.85 },
          ],
          { isFinal: true, length: 2 },
        ),
      },
    });
    FakeLocaleRecognition.last!.onend?.();
    const res = await p;
    expect(res.alternatives[0]).toBe("ఫిక్స్‌డ్ డిపాజిట్");
  });
});

function makeTranscribeReq(body: unknown, method = "POST", contentType = "application/json"): Request {
  return new Request("http://127.0.0.1:8443/api/transcribe", {
    method,
    headers: { "Content-Type": contentType },
    body: method === "GET" ? undefined : JSON.stringify(body),
  });
}

describe("shared/transcribeHandler.ts", () => {
  it("enforces POST-only, JSON content-type, audio mime allowlist, 1.5MB cap, and missing key 503", async () => {
    expect((await handleTranscribeRequest(makeTranscribeReq({}, "GET"), { GEMINI_API_KEY: "k" })).status).toBe(405);
    expect((await handleTranscribeRequest(makeTranscribeReq({}, "POST", "text/plain"), { GEMINI_API_KEY: "k" })).status).toBe(415);
    expect(
      (
        await handleTranscribeRequest(
          makeTranscribeReq({ audioBase64: "AAAA", mimeType: "audio/mpeg" }),
          { GEMINI_API_KEY: "k" },
        )
      ).status,
    ).toBe(400);

    // > 1.5 MB decoded base64 (~2.1M chars) -> 413
    const huge = "A".repeat(2_200_000);
    expect(
      (
        await handleTranscribeRequest(
          makeTranscribeReq({ audioBase64: huge, mimeType: "audio/webm;codecs=opus" }),
          { GEMINI_API_KEY: "k" },
        )
      ).status,
    ).toBe(413);

    const noKeyRes = await handleTranscribeRequest(
      makeTranscribeReq({ audioBase64: "AAAA", mimeType: "audio/webm;codecs=opus" }),
      { GEMINI_API_KEY: "" },
    );
    expect(noKeyRes.status).toBe(503);
    expect(await noKeyRes.json()).toEqual({ fallback: true, reason: "KEY_NOT_SET" });
  });

  it("strips codec suffix, sends x-goog-api-key header, omits sampling params, and hides secrets on error", async () => {
    const captured: {
      url: string;
      headers: Record<string, string>;
      body: { generationConfig: Record<string, unknown>; contents: Array<{ parts: Array<{ inlineData?: { mimeType: string } }> }> } | null;
    } = { url: "", headers: {}, body: null };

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
                      transcript: "ఫిక్స్‌డ్ డిపాజిట్ అంటే ఏమిటి?",
                      detectedLang: "te",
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

    const okRes = await handleTranscribeRequest(
      makeTranscribeReq({ audioBase64: "AAAA", mimeType: "audio/webm;codecs=opus", hintLang: "en" }),
      { GEMINI_API_KEY: "super-secret-gemini-key" },
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("Cache-Control")).toBe("no-store");
    expect(captured.url).not.toContain("super-secret-gemini-key");
    expect(captured.headers["x-goog-api-key"]).toBe("super-secret-gemini-key");
    expect(captured.body!.generationConfig).not.toHaveProperty("temperature");
    expect(captured.body!.generationConfig).not.toHaveProperty("top_p");
    expect(captured.body!.generationConfig).not.toHaveProperty("top_k");
    expect(captured.body!.contents[0].parts[1].inlineData?.mimeType).toBe("audio/webm");
    expect(await okRes.json()).toEqual({
      transcript: "ఫిక్స్‌డ్ డిపాజిట్ అంటే ఏమిటి?",
      detectedLang: "te",
    });

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response("bad key super-secret-gemini-key", { status: 400 }),
    ) as unknown as typeof fetch;
    const errRes = await handleTranscribeRequest(
      makeTranscribeReq({ audioBase64: "AAAA", mimeType: "audio/webm" }),
      { GEMINI_API_KEY: "super-secret-gemini-key" },
    );
    expect(errRes.status).toBe(503);
    const errText = await errRes.text();
    expect(errText).not.toContain("super-secret-gemini-key");
    expect(JSON.parse(errText)).toEqual({ fallback: true, reason: "UPSTREAM_400", upstreamStatus: 400 });
  });
});

describe("Multilingual TTS cleanup, NO_OS_VOICE guard & eleven_v4 retry", () => {
  it("cleans markdown/arrows/emojis and converts ₹ amounts to speakable words", () => {
    expect(prepareTextForTts("**Pay** ₹80,000 → Counter ✅", "te")).toBe("Pay 80000 రూపాయలు Counter");
    expect(prepareTextForTts("Deposit ₹5,000 → OK", "hi")).toBe("Deposit 5000 रुपये OK");
    expect(prepareTextForTts("Deposit ₹5,000 → OK", "en")).toBe("Deposit 5000 rupees OK");

    const longText = `${"This is a clear sentence for banking help. ".repeat(10)}`;
    const truncated = truncateForTts(longText, 280);
    expect(truncated.length).toBeLessThanOrEqual(280);
    expect(truncated.endsWith(".")).toBe(true);
  });

  it("never feeds Telugu script to an English OS voice and reports NO_OS_VOICE cleanly", async () => {
    const speakBrowser = vi.fn().mockResolvedValue(true);
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ fallback: true, reason: "KEY_NOT_SET" }), { status: 503 }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const out = createVoiceOutput(
      {},
      {
        hasBrowserVoiceForLang: (l) => l === "en",
        speakWithBrowserVoice: speakBrowser,
      },
    );
    out.unlock();
    const res = await out.speakBuddyReply("te", "ఫిక్స్‌డ్ డిపాజిట్ అంటే మీ డబ్బును భద్రంగా దాచడం.", {
      useElevenLabs: true,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const sentBody = JSON.parse(String(fetchMock.mock.calls[0][1].body)) as { lang: string };
    expect(sentBody.lang).toBe("te");
    expect(speakBrowser).not.toHaveBeenCalled();
    expect(res.played).toBe(false);
    expect(res.provider).toBe("text-fallback");
    expect(res.reason).toBe("KEY_NOT_SET");

    const localOnly = await out.speakBuddyReply("te", "ఫిక్స్‌డ్ డిపాజిట్", { useElevenLabs: false });
    expect(localOnly.reason).toBe("NO_OS_VOICE");
  });

  it("retries eleven_v4 once if eleven_v4_turbo returns 400/404 and truncates >280 chars cleanly", async () => {
    __clearTtsCacheForTests();
    const modelsCalled: string[] = [];
    globalThis.fetch = vi.fn().mockImplementation(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as { model_id: string; text: string; language_code?: string };
      modelsCalled.push(body.model_id);
      expect(body.text.length).toBeLessThanOrEqual(280);
      expect(body.language_code).toBe("te");
      if (modelsCalled.length === 1) {
        return new Response("model not found", { status: 404 });
      }
      return new Response(new Uint8Array([0x49, 0x44, 0x33]), {
        status: 200,
        headers: { "Content-Type": "audio/mpeg" },
      });
    }) as unknown as typeof fetch;

    const longReply = "బ్యాంకుకు పాస్‌బుక్ తీసుకురండి. ".repeat(18);
    const res = await handleTtsRequest(
      new Request("http://127.0.0.1:8443/api/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: longReply, lang: "te" }),
      }),
      { ELEVENLABS_API_KEY: "el-test", ELEVENLABS_MODEL_ID: "eleven_v4_turbo" },
    );
    expect(res.status).toBe(200);
    expect(modelsCalled).toEqual(["eleven_v4_turbo", "eleven_v4"]);
  });
});
