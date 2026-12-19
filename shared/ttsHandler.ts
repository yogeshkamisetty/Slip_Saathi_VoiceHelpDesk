/**
 * Shared ElevenLabs Free-Tier TTS handler using pure Web Fetch API types
 * (zero heavy SDKs, zero Node-only imports).
 * Strictly for dynamic AI Buddy replies only — static 185 MP3 clips remain in `public/audio/`.
 */
import { isSensitiveBuddyText } from "./privacyScrubber.ts";

export interface TtsHandlerEnv {
  ELEVENLABS_API_KEY?: string;
  ELEVENLABS_VOICE_ID?: string;
  ELEVENLABS_MODEL_ID?: string;
}

type TtsLang = "en" | "hi" | "te";

const DEFAULT_VOICE_ID = "JBFqnCBsd6RMkjVDRZzb"; // George — pre-made voice allowed on Free API
const DEFAULT_MODEL_ID = "eleven_v4_turbo"; // Supports English, Hindi, Telugu
const FALLBACK_MODEL_ID = "eleven_v4";
const MAX_TTS_CHARS = 280;
const MAX_BODY_BYTES = 4_096;
const UPSTREAM_TIMEOUT_MS = 8_000;
const MAX_CACHE_ENTRIES = 60;

// In-memory LRU-like Map cache so repeated Buddy replies consume 0 extra credits.
const audioCache = new Map<string, Uint8Array>();

export function __clearTtsCacheForTests(): void {
  audioCache.clear();
}

function getCachedAudio(key: string): Uint8Array | undefined {
  const hit = audioCache.get(key);
  if (!hit) return undefined;
  audioCache.delete(key);
  audioCache.set(key, hit);
  return hit;
}

function setCachedAudio(key: string, bytes: Uint8Array): void {
  if (audioCache.has(key)) audioCache.delete(key);
  while (audioCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = audioCache.keys().next().value;
    if (oldestKey === undefined) break;
    audioCache.delete(oldestKey);
  }
  audioCache.set(key, bytes);
}

/**
 * Truncates long AI replies cleanly on a sentence boundary (<= 280 chars)
 * so Telugu/Hindi answers still speak smoothly without wasting Free-tier credits.
 */
export function truncateAtSentenceBoundary(text: string, maxChars: number = MAX_TTS_CHARS): string {
  const clean = text.trim();
  if (clean.length <= maxChars) return clean;
  const slice = clean.slice(0, maxChars);
  const lastBreak = Math.max(
    slice.lastIndexOf(". "),
    slice.lastIndexOf("।"),
    slice.lastIndexOf("॥"),
    slice.lastIndexOf("?"),
    slice.lastIndexOf("!"),
    slice.lastIndexOf("."),
  );
  if (lastBreak >= Math.floor(maxChars * 0.45)) {
    return slice.slice(0, lastBreak + 1).trim();
  }
  const lastSpace = slice.lastIndexOf(" ");
  return (lastSpace > 20 ? slice.slice(0, lastSpace) : slice).trim();
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function audioResponse(bytes: Uint8Array): Response {
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Content-Type": "audio/mpeg",
      "Cache-Control": "private, max-age=3600",
    },
  });
}

async function callElevenLabsOnce(params: {
  voiceId: string;
  modelId: string;
  apiKey: string;
  text: string;
  lang: TtsLang;
}): Promise<
  | { ok: true; bytes: Uint8Array }
  | { ok: false; status: number; reason: string; retryableModel: boolean }
> {
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(params.voiceId)}?output_format=mp3_44100_128`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const upstreamPayload: Record<string, string> = {
      text: params.text,
      model_id: params.modelId,
      ...(params.modelId !== "eleven_multilingual_v2" ? { language_code: params.lang } : {}),
    };

    const upstreamRes = await fetch(url, {
      method: "POST",
      headers: {
        "xi-api-key": params.apiKey,
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body: JSON.stringify(upstreamPayload),
      signal: controller.signal,
    });

    if (!upstreamRes.ok) {
      return {
        ok: false,
        status: upstreamRes.status,
        reason: `UPSTREAM_${upstreamRes.status}`,
        retryableModel:
          params.modelId === "eleven_v4_turbo" &&
          (upstreamRes.status === 400 || upstreamRes.status === 404),
      };
    }

    const bytes = new Uint8Array(await upstreamRes.arrayBuffer());
    if (bytes.byteLength === 0) {
      return { ok: false, status: 502, reason: "TTS_UNAVAILABLE", retryableModel: false };
    }
    return { ok: true, bytes };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      status: isAbort ? 504 : 502,
      reason: isAbort ? "TIMEOUT" : "TTS_UNAVAILABLE",
      retryableModel: false,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function handleTtsRequest(
  request: Request,
  env: TtsHandlerEnv,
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

  let body: { text?: unknown; lang?: unknown };
  try {
    body = JSON.parse(rawBodyText) as { text?: unknown; lang?: unknown };
  } catch {
    return jsonResponse({ error: "INVALID_JSON" }, 400);
  }

  const rawText = typeof body.text === "string" ? body.text.trim() : "";
  if (!rawText) {
    return jsonResponse({ error: "EMPTY_TEXT" }, 400);
  }

  const lang: TtsLang =
    body.lang === "en" || body.lang === "hi" || body.lang === "te" ? body.lang : "en";
  if (body.lang !== undefined && body.lang !== "en" && body.lang !== "hi" && body.lang !== "te") {
    return jsonResponse({ error: "INVALID_LANG" }, 400);
  }

  // Block sensitive secrets before truncation or calling ElevenLabs
  if (isSensitiveBuddyText(rawText)) {
    return jsonResponse({ error: "SENSITIVE_CONTENT_BLOCKED" }, 400);
  }

  const text = truncateAtSentenceBoundary(rawText, MAX_TTS_CHARS);

  const apiKey = (env.ELEVENLABS_API_KEY ?? "").trim();
  if (!apiKey) {
    return jsonResponse({ fallback: true, reason: "KEY_NOT_SET" }, 503);
  }

  const voiceId = (env.ELEVENLABS_VOICE_ID ?? "").trim() || DEFAULT_VOICE_ID;
  const primaryModel = (env.ELEVENLABS_MODEL_ID ?? "").trim() || DEFAULT_MODEL_ID;
  const cacheKey = `${lang}:${primaryModel}:${voiceId}:${text}`;

  const cached = getCachedAudio(cacheKey);
  if (cached) {
    return audioResponse(cached);
  }

  let result = await callElevenLabsOnce({
    voiceId,
    modelId: primaryModel,
    apiKey,
    text,
    lang,
  });

  // One automatic retry with "eleven_v4" if "eleven_v4_turbo" returns 400/404
  if (!result.ok && result.retryableModel) {
    result = await callElevenLabsOnce({
      voiceId,
      modelId: FALLBACK_MODEL_ID,
      apiKey,
      text,
      lang,
    });
  }

  // Critical: never echo upstream error details that could leak key info
  if (!result.ok) {
    return jsonResponse(
      { fallback: true, reason: result.reason, upstreamStatus: result.status },
      503,
    );
  }

  setCachedAudio(cacheKey, result.bytes);
  return audioResponse(result.bytes);
}
