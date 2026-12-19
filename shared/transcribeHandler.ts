/**
 * Shared audio transcription handler (pure Web Fetch API, zero Node-only imports).
 * Reuses existing GEMINI_API_KEY for true "Speak Any Language" auto-detect STT
 * across Indian English, Telugu (script), and Hindi (Devanagari).
 */

export interface TranscribeHandlerEnv {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
}

export type TranscribeLang = "en" | "hi" | "te";

export interface TranscribeResponsePayload {
  transcript: string;
  detectedLang: TranscribeLang;
}

const DEFAULT_PRIMARY_MODEL = "gemini-3.5-flash-lite";
const FALLBACK_MODEL = "gemini-3.8-flash";
const GEMINI_TIMEOUT_MS = 10_000;
const MAX_DECODED_AUDIO_BYTES = 1_572_864; // 1.5 MB (~15–20 s compressed voice)
const ALLOWED_MIME_TYPES = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/ogg",
  "audio/wav",
]);

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function normalizeMimeType(raw: string): string {
  return raw.split(";")[0].trim().toLowerCase();
}

function estimateBase64Bytes(base64: string): number {
  const clean = base64.replace(/\s+/g, "");
  const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

const TRANSCRIBE_SCHEMA = {
  type: "OBJECT",
  properties: {
    transcript: { type: "STRING" },
    detectedLang: { type: "STRING", enum: ["en", "hi", "te"] },
  },
  required: ["transcript", "detectedLang"],
};

function buildPrompt(hintLang?: TranscribeLang): string {
  return [
    "Transcribe this short banking help desk audio clip accurately.",
    "Output ONLY the spoken words as transcript — do NOT answer the question.",
    "Languages: Indian English (en), Telugu in Telugu script (te), Hindi in Devanagari script (hi), or mixed Tenglish/Hinglish.",
    "Preserve banking amounts and terms accurately (e.g., 5000, 80000, 1.5 lakh, FD, PAN, deposit, withdraw).",
    `If the clip is silence or unintelligible noise only, return empty transcript and detectedLang='${hintLang ?? "en"}'.`,
  ].join(" ");
}

async function callGeminiTranscribe(params: {
  model: string;
  apiKey: string;
  audioBase64: string;
  mimeType: string;
  hintLang?: TranscribeLang;
}): Promise<
  | { ok: true; payload: TranscribeResponsePayload }
  | { ok: false; status: number; reason: string; retryable: boolean }
> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(params.model)}:generateContent`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);

  try {
    // CRITICAL: NO temperature, top_p, or top_k in generationConfig
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": params.apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              { text: buildPrompt(params.hintLang) },
              {
                inlineData: {
                  mimeType: params.mimeType,
                  data: params.audioBase64,
                },
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: TRANSCRIBE_SCHEMA,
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
      const parsed = JSON.parse(rawText) as { transcript?: unknown; detectedLang?: unknown };
      const transcript = typeof parsed.transcript === "string" ? parsed.transcript.trim().slice(0, 600) : "";
      const detectedLang: TranscribeLang =
        parsed.detectedLang === "te" || parsed.detectedLang === "hi" || parsed.detectedLang === "en"
          ? parsed.detectedLang
          : params.hintLang ?? "en";
      return { ok: true, payload: { transcript, detectedLang } };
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

export async function handleTranscribeRequest(
  request: Request,
  env: TranscribeHandlerEnv,
): Promise<Response> {
  if (request.method !== "POST") {
    return jsonResponse({ error: "METHOD_NOT_ALLOWED" }, 405);
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return jsonResponse({ error: "UNSUPPORTED_MEDIA_TYPE" }, 415);
  }

  let body: { audioBase64?: unknown; mimeType?: unknown; hintLang?: unknown };
  try {
    body = (await request.json()) as {
      audioBase64?: unknown;
      mimeType?: unknown;
      hintLang?: unknown;
    };
  } catch {
    return jsonResponse({ error: "INVALID_JSON" }, 400);
  }

  const rawMime = typeof body.mimeType === "string" ? body.mimeType : "";
  const mimeType = normalizeMimeType(rawMime);
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    return jsonResponse({ error: "UNSUPPORTED_AUDIO_MIME" }, 400);
  }

  const audioBase64 = typeof body.audioBase64 === "string" ? body.audioBase64.trim() : "";
  if (!audioBase64) {
    return jsonResponse({ error: "EMPTY_AUDIO" }, 400);
  }
  const decodedBytes = estimateBase64Bytes(audioBase64);
  if (decodedBytes <= 0) {
    return jsonResponse({ error: "EMPTY_AUDIO" }, 400);
  }
  if (decodedBytes > MAX_DECODED_AUDIO_BYTES) {
    return jsonResponse({ error: "AUDIO_TOO_LARGE", maxBytes: MAX_DECODED_AUDIO_BYTES }, 413);
  }

  const hintLang: TranscribeLang | undefined =
    body.hintLang === "te" || body.hintLang === "hi" || body.hintLang === "en"
      ? body.hintLang
      : undefined;

  const apiKey = (env.GEMINI_API_KEY ?? "").trim();
  if (!apiKey) {
    return jsonResponse({ fallback: true, reason: "KEY_NOT_SET" }, 503);
  }

  const primaryModel = (env.GEMINI_MODEL ?? "").trim() || DEFAULT_PRIMARY_MODEL;
  let result = await callGeminiTranscribe({
    model: primaryModel,
    apiKey,
    audioBase64,
    mimeType,
    hintLang,
  });

  if (!result.ok && result.retryable && primaryModel !== FALLBACK_MODEL) {
    result = await callGeminiTranscribe({
      model: FALLBACK_MODEL,
      apiKey,
      audioBase64,
      mimeType,
      hintLang,
    });
  }

  if (!result.ok) {
    return jsonResponse(
      { fallback: true, reason: result.reason, upstreamStatus: result.status },
      result.status === 429 ? 429 : 503,
    );
  }

  return jsonResponse(result.payload, 200);
}
