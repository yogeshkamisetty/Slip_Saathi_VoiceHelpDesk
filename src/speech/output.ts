import { speak as apiSpeak, isLocalMode } from "../api";
import { isSimulatedOffline } from "../data/offlineMode";
import { DIGIT_WORDS, formatTemplate, getRawTemplate, splitTemplateAtPlaceholders } from "../i18n";
import type { Lang } from "../types";
import rawBundle from "../../seed/strings.json";

export type PlaybackStep =
  | {
      kind: "fixedClip";
      clipUrl: string;
      fallbackText: string;
    }
  | {
      kind: "digitClip";
      clipUrl: string;
      digit: string;
      fallbackText: string;
    }
  | {
      kind: "dynamicValue";
      placeholder: "amount" | "total" | "name" | string;
      value: string;
      isAmountLike: boolean;
    };

const DIGIT_PLACEHOLDERS = new Set(["digits", "last4", "token"]);
const AMOUNT_PLACEHOLDERS = new Set(["amount", "total", "notesTotal", "remaining"]);

/** Languages that have verified pre-baked MP3 clip packs in `public/audio/<lang>/`. */
export const SUPPORTED_AUDIO_LANGS: ReadonlySet<Lang> = new Set<Lang>(["en", "hi", "te"]);

export const POST_SPEECH_GUARD_MS = 250;
const CANCEL_SETTLE_DELAY_MS = 50;
const VOICE_LOAD_TIMEOUT_MS = 2_000;
const UTTERANCE_WATCHDOG_MS = 12_000;

/**
 * Normalizes Vite BASE_URL + relative audio path so double slashes never occur
 * (works on `/`, `/subpath/`, and subpath deployments).
 */
export function buildAudioClipUrl(lang: Lang, filename: string): string {
  const rawBase =
    typeof import.meta !== "undefined" && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL
      : "/";
  const normalizedBase = rawBase.endsWith("/") ? rawBase : `${rawBase}/`;
  return `${normalizedBase}audio/${lang}/${filename}`;
}

export function hasPrebakedAudioPack(lang: Lang): boolean {
  return SUPPORTED_AUDIO_LANGS.has(lang);
}

export function splitIntoSentences(text: string): string[] {
  const parts = text
    .split(/(?<=[.!?।॥])\s+/u)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  return parts.length > 0 ? parts : text.trim() ? [text.trim()] : [];
}

export function buildPlaybackPlan(
  lang: Lang,
  key: string,
  params?: Record<string, string | number>,
): PlaybackStep[] {
  const template = getRawTemplate(lang, key);
  if (!template) return [];

  const { fixedParts, placeholders } = splitTemplateAtPlaceholders(template);
  const steps: PlaybackStep[] = [];
  const audioAvailable = hasPrebakedAudioPack(lang);

  for (let index = 0; index < fixedParts.length; index += 1) {
    const fixedText = fixedParts[index]?.trim() ?? "";
    if (fixedText.length > 0) {
      steps.push({
        kind: "fixedClip",
        clipUrl: audioAvailable ? buildAudioClipUrl(lang, `${key}__${index}.mp3`) : "",
        fallbackText: fixedText,
      });
    }

    if (index < placeholders.length) {
      const placeholder = placeholders[index];
      const rawValue = String(params?.[placeholder] ?? "").trim();
      if (!rawValue) continue;

      if (DIGIT_PLACEHOLDERS.has(placeholder)) {
        const prefixLetters = rawValue.match(/^[A-Za-z]+/)?.[0];
        if (prefixLetters) {
          steps.push({
            kind: "dynamicValue",
            placeholder: "name",
            value: prefixLetters,
            isAmountLike: false,
          });
        }
        const digitsOnly = rawValue.replace(/\D/g, "");
        for (const digitChar of digitsOnly) {
          const digitIdx = Number(digitChar);
          steps.push({
            kind: "digitClip",
            clipUrl: audioAvailable ? buildAudioClipUrl(lang, `digit_${digitChar}.mp3`) : "",
            digit: digitChar,
            fallbackText: DIGIT_WORDS[lang]?.[digitIdx] ?? digitChar,
          });
        }
      } else {
        steps.push({
          kind: "dynamicValue",
          placeholder,
          value: rawValue,
          isAmountLike: AMOUNT_PLACEHOLDERS.has(placeholder),
        });
      }
    }
  }

  return steps;
}

/**
 * Computes all MP3 clip URLs belonging to a single language pack so only the
 * selected language (~2.4–2.9 MB) is lazily preloaded into the Service Worker cache.
 */
export function listLanguageAudioUrls(lang: Lang): string[] {
  if (!hasPrebakedAudioPack(lang)) return [];
  const dict = (rawBundle.strings as Record<Lang, Record<string, string>>)[lang];
  if (!dict) return [];

  const urls = new Set<string>();
  for (let d = 0; d <= 9; d += 1) {
    urls.add(buildAudioClipUrl(lang, `digit_${d}.mp3`));
  }
  for (const [key, template] of Object.entries(dict)) {
    if (key.startsWith("ui.") || key.startsWith("label.")) continue;
    const { fixedParts } = splitTemplateAtPlaceholders(template);
    fixedParts.forEach((part, idx) => {
      if (part.trim().length > 0) {
        urls.add(buildAudioClipUrl(lang, `${key}__${idx}.mp3`));
      }
    });
  }
  return Array.from(urls);
}

const preloadedLangs = new Set<Lang>();

export function preloadLanguageAudio(lang: Lang): void {
  if (typeof window === "undefined" || !hasPrebakedAudioPack(lang) || preloadedLangs.has(lang)) {
    return;
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return;
  }
  if (!("serviceWorker" in navigator) || !navigator.serviceWorker.controller) {
    return;
  }
  preloadedLangs.add(lang);
  const urls = listLanguageAudioUrls(lang);
  navigator.serviceWorker.controller.postMessage({
    type: "PRELOAD_AUDIO_URLS",
    urls,
  });
}

export interface VoiceOutputCallbacks {
  onPlayingChange?: (playing: boolean) => void;
  onVisualFallbackChange?: (enlargeText: boolean) => void;
  onBeforePlay?: () => void;
}

export interface VoiceOutputDeps {
  playAudioUrl?: (url: string, signal: AbortSignal) => Promise<boolean>;
  speakWithBrowserVoice?: (text: string, lang: Lang, signal: AbortSignal) => Promise<boolean>;
  hasBrowserVoiceForLang?: (lang: Lang) => Promise<boolean> | boolean;
  fetchCloudTts?: (
    text: string,
    lang: Lang,
    timeoutMs: number,
    signal: AbortSignal,
  ) => Promise<Blob | null>;
  playBlob?: (blob: Blob, signal: AbortSignal) => Promise<boolean>;
  playBeep?: () => Promise<void>;
  cancelDelayMs?: number;
}

const LOCALE_BCP47: Record<Lang, string> = {
  en: "en-IN",
  hi: "hi-IN",
  te: "te-IN",
  ta: "ta-IN",
};

let sharedAudioElement: HTMLAudioElement | null = null;
let sharedAudioContext: AudioContext | null = null;

function getOrCreateSharedAudio(): HTMLAudioElement | null {
  if (typeof Audio === "undefined") return null;
  if (!sharedAudioElement) {
    sharedAudioElement = new Audio();
    sharedAudioElement.preload = "auto";
  }
  return sharedAudioElement;
}

export function getOrCreateSharedAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioContext) {
    try {
      sharedAudioContext = new Ctx();
    } catch {
      return null;
    }
  }
  if (sharedAudioContext.state === "suspended") {
    void sharedAudioContext.resume().catch(() => {});
  }
  return sharedAudioContext;
}

function primeAudioContextSynchronously(ctx: AudioContext): void {
  try {
    const buffer = ctx.createBuffer(1, 1, ctx.sampleRate || 22050);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    src.start(0);
  } catch {
    // Ignore autoplay restriction in headless / non-gesture environments
  }
}

export async function playShortTurnBeep(): Promise<void> {
  const ctx = getOrCreateSharedAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") {
      await Promise.race([
        ctx.resume(),
        new Promise<void>((resolve) => setTimeout(resolve, 250)),
      ]);
    }
    if (ctx.state !== "running") return;
    await new Promise<void>((resolve) => {
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        clearTimeout(safety);
        resolve();
      };
      const safety = setTimeout(done, 250);
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(780, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.12, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.onended = done;
      osc.start(now);
      osc.stop(now + 0.095);
    });
  } catch {
    // Ignore Web Audio policy restrictions
  }
}

function delayCancelable(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0 || signal.aborted) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Loads OS speechSynthesis voices dynamically.
 * NEVER permanently caches an empty array — retries on subsequent calls if browser
 * voices had not initialized yet on first query.
 */
export async function ensureVoicesLoaded(): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return [];
  }
  const immediate = window.speechSynthesis.getVoices();
  if (immediate.length > 0) {
    return immediate;
  }
  return new Promise<SpeechSynthesisVoice[]>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.removeEventListener("voiceschanged", onChanged);
      clearTimeout(timer);
      resolve(window.speechSynthesis.getVoices());
    };
    const onChanged = () => {
      if (window.speechSynthesis.getVoices().length > 0) {
        finish();
      }
    };
    window.speechSynthesis.addEventListener("voiceschanged", onChanged);
    const timer = setTimeout(finish, VOICE_LOAD_TIMEOUT_MS);
  });
}

function pickVoiceFromList(voices: SpeechSynthesisVoice[], lang: Lang): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;
  const exact = LOCALE_BCP47[lang].toLowerCase();
  return (
    voices.find((v) => v.lang.toLowerCase() === exact) ??
    voices.find((v) => v.lang.toLowerCase().startsWith(lang)) ??
    null
  );
}

export async function findBrowserVoiceForLang(lang: Lang): Promise<SpeechSynthesisVoice | null> {
  const voices = await ensureVoicesLoaded();
  return pickVoiceFromList(voices, lang);
}

export async function listAvailableVoiceLanguages(): Promise<Record<Lang, string | null>> {
  // Query ensureVoicesLoaded() ONCE instead of 4 sequential 2s waits (8s -> <=2s worst case).
  const voices = await ensureVoicesLoaded();
  return {
    en: pickVoiceFromList(voices, "en")?.name ?? null,
    hi: pickVoiceFromList(voices, "hi")?.name ?? null,
    te: pickVoiceFromList(voices, "te")?.name ?? null,
    ta: pickVoiceFromList(voices, "ta")?.name ?? null,
  };
}

function defaultPlayAudioUrl(url: string, signal: AbortSignal): Promise<boolean> {
  if (!url) return Promise.resolve(false);
  const audio = getOrCreateSharedAudio();
  if (!audio) return Promise.resolve(false);

  return new Promise<boolean>((resolve) => {
    if (signal.aborted) {
      resolve(false);
      return;
    }

    const cleanup = () => {
      audio.onended = null;
      audio.onerror = null;
    };

    const onAbort = () => {
      cleanup();
      audio.pause();
      audio.removeAttribute("src");
      resolve(false);
    };

    signal.addEventListener("abort", onAbort, { once: true });

    audio.onended = () => {
      signal.removeEventListener("abort", onAbort);
      cleanup();
      resolve(true);
    };

    audio.onerror = () => {
      signal.removeEventListener("abort", onAbort);
      cleanup();
      resolve(false);
    };

    audio.pause();
    audio.src = url;
    audio.play().catch(() => {
      signal.removeEventListener("abort", onAbort);
      cleanup();
      resolve(false);
    });
  });
}

function defaultPlayBlob(blob: Blob, signal: AbortSignal): Promise<boolean> {
  if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
    return Promise.resolve(false);
  }
  const objectUrl = URL.createObjectURL(blob);
  return defaultPlayAudioUrl(objectUrl, signal).finally(() => {
    URL.revokeObjectURL(objectUrl);
  });
}

async function speakSingleSentence(
  sentence: string,
  voice: SpeechSynthesisVoice,
  lang: Lang,
  signal: AbortSignal,
  cancelDelayMs: number,
): Promise<boolean> {
  if (signal.aborted) return false;

  // Fix Chromium race condition: only cancel if speaking/pending, then wait ~50ms before speak()
  try {
    if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
      window.speechSynthesis.cancel();
      await delayCancelable(cancelDelayMs, signal);
      if (signal.aborted) return false;
    }
  } catch {
    // Ignore
  }

  return new Promise<boolean>((resolve) => {
    if (signal.aborted) {
      resolve(false);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(sentence);
    utterance.voice = voice;
    utterance.lang = voice.lang || LOCALE_BCP47[lang];
    utterance.rate = 0.88;

    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(watchdog);
      signal.removeEventListener("abort", onAbort);
      resolve(ok);
    };

    const onAbort = () => {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
      finish(false);
    };

    const watchdog = setTimeout(() => {
      // Prevent stuck onend event on mobile Chrome from freezing the voice queue forever
      finish(false);
    }, UTTERANCE_WATCHDOG_MS);

    signal.addEventListener("abort", onAbort, { once: true });
    utterance.onend = () => finish(true);
    utterance.onerror = () => finish(false);

    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      finish(false);
    }
  });
}

async function defaultSpeakWithBrowserVoice(
  text: string,
  lang: Lang,
  signal: AbortSignal,
  cancelDelayMs: number,
): Promise<boolean> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return false;
  }
  const voice = await findBrowserVoiceForLang(lang);
  if (!voice) {
    return false;
  }
  const sentences = splitIntoSentences(text);
  for (const sentence of sentences) {
    if (signal.aborted) return false;
    const ok = await speakSingleSentence(sentence, voice, lang, signal, cancelDelayMs);
    if (!ok) return false;
  }
  return true;
}

/**
 * In Local Demo Mode we NEVER call `/api/speak` and NEVER return a fake silent WAV blob.
 * Optional remote cloud TTS only runs when explicitly enabled via `VITE_DATA_MODE=remote`.
 */
async function defaultFetchCloudTts(
  text: string,
  lang: Lang,
  timeoutMs: number,
  signal: AbortSignal,
): Promise<Blob | null> {
  if (isLocalMode()) {
    return null;
  }
  try {
    return await apiSpeak(text.slice(0, 200), lang, timeoutMs, signal);
  } catch {
    return null;
  }
}

export interface BuddyTtsResult {
  played: boolean;
  provider: "elevenlabs" | "browser" | "text-fallback";
  reason?: string;
}

/**
 * Cleans dynamic AI replies for speech synthesis:
 * - Strips markdown (*, _, #, `), arrows, and emojis
 * - Converts ₹80,000 -> speakable words ("80000 రూపాయలు" / "80000 rupees" / "80000 रुपये")
 */
export function prepareTextForTts(text: string, lang: Lang): string {
  const rupeeWord = lang === "te" ? "రూపాయలు" : lang === "hi" ? "रुपये" : "rupees";
  return text
    .replace(/₹\s*(\d[\d,]*(?:\.\d+)?)/g, (_m, amt: string) => `${amt.replace(/,/g, "")} ${rupeeWord}`)
    .replace(/[→←↑↓•●▪▸]/g, " ")
    .replace(/[*_#`~>]/g, "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Truncates text cleanly on a sentence boundary (<= maxChars) for Free-tier TTS safety. */
export function truncateForTts(text: string, maxChars: number = 280): string {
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

export interface SpeakBuddyReplyOptions {
  useElevenLabs?: boolean;
  endpoint?: string;
  timeoutMs?: number;
}

export interface VoiceOutputController {
  readonly isUnlocked: boolean;
  readonly isPlaying: boolean;
  readonly lastEndedAt: number;
  unlock(): void;
  stop(): void;
  playBeep(): Promise<void>;
  playClipTest(lang: Lang): Promise<boolean>;
  waitForQuiet(postSpeechGapMs?: number): Promise<void>;
  speak(lang: Lang, key: string, params?: Record<string, string | number>): Promise<boolean>;
  speakText(lang: Lang, text: string): Promise<boolean>;
  speakBuddyReply(
    lang: Lang,
    text: string,
    options?: SpeakBuddyReplyOptions,
  ): Promise<BuddyTtsResult>;
}

export function createVoiceOutput(
  callbacks: VoiceOutputCallbacks = {},
  deps: VoiceOutputDeps = {},
): VoiceOutputController {
  let unlocked = false;
  let playing = false;
  let lastEndedTimestamp = 0;
  let currentAbort: AbortController | null = null;
  let playingWaiters: (() => void)[] = [];
  // Client-side LRU Blob cache (max 40 entries) so Buddy Replay spends 0 extra ElevenLabs credits
  const buddyBlobCache = new Map<string, Blob>();
  let activeTtsFetchAbort: AbortController | null = null;
  const MAX_BUDDY_BLOB_CACHE = 40;

  const getCachedBuddyBlob = (key: string): Blob | undefined => {
    const hit = buddyBlobCache.get(key);
    if (!hit) return undefined;
    buddyBlobCache.delete(key);
    buddyBlobCache.set(key, hit);
    return hit;
  };

  const putCachedBuddyBlob = (key: string, blob: Blob): void => {
    if (buddyBlobCache.has(key)) buddyBlobCache.delete(key);
    while (buddyBlobCache.size >= MAX_BUDDY_BLOB_CACHE) {
      const oldest = buddyBlobCache.keys().next().value;
      if (oldest === undefined) break;
      buddyBlobCache.delete(oldest);
    }
    buddyBlobCache.set(key, blob);
  };

  const cancelDelayMs = deps.cancelDelayMs ?? CANCEL_SETTLE_DELAY_MS;
  const playUrl = deps.playAudioUrl ?? defaultPlayAudioUrl;
  const playBlob = deps.playBlob ?? defaultPlayBlob;
  const speakBrowser =
    deps.speakWithBrowserVoice ??
    ((text: string, lang: Lang, signal: AbortSignal) =>
      defaultSpeakWithBrowserVoice(text, lang, signal, cancelDelayMs));
  const hasVoice =
    deps.hasBrowserVoiceForLang ?? (async (l: Lang) => (await findBrowserVoiceForLang(l)) !== null);
  const fetchCloud = deps.fetchCloudTts ?? defaultFetchCloudTts;
  const beepFn = deps.playBeep ?? playShortTurnBeep;

  const setPlaying = (next: boolean) => {
    if (playing !== next) {
      playing = next;
      if (!next) {
        lastEndedTimestamp = Date.now();
        const waiters = playingWaiters;
        playingWaiters = [];
        waiters.forEach((w) => w());
      }
      callbacks.onPlayingChange?.(next);
    }
  };

  const playDigitsFallback = async (
    rawValue: string,
    lang: Lang,
    signal: AbortSignal,
  ): Promise<boolean> => {
    const digits = rawValue.replace(/\D/g, "");
    if (!digits) return false;
    const canUseClips = hasPrebakedAudioPack(lang);
    let allPlayed = true;
    for (const d of digits) {
      if (signal.aborted) return false;
      const ok = canUseClips ? await playUrl(buildAudioClipUrl(lang, `digit_${d}.mp3`), signal) : false;
      if (!ok) {
        const word = DIGIT_WORDS[lang]?.[Number(d)] ?? d;
        const browserOk = await speakBrowser(word, lang, signal);
        if (!browserOk) {
          allPlayed = false;
          break;
        }
      }
    }
    return allPlayed;
  };

  return {
    get isUnlocked(): boolean {
      return unlocked;
    },

    get isPlaying(): boolean {
      return playing;
    },

    get lastEndedAt(): number {
      return lastEndedTimestamp;
    },

    unlock(): void {
      if (!unlocked) {
        unlocked = true;
        const audio = getOrCreateSharedAudio();
        const ctx = getOrCreateSharedAudioContext();
        if (ctx) {
          primeAudioContextSynchronously(ctx);
        }
        // Safe synchronous HTMLAudioElement prime for strict mobile Safari/Chrome policies
        if (audio) {
          try {
            const p = audio.play();
            if (p && typeof p.then === "function") {
              p.then(() => {
                if (!playing) audio.pause();
              }).catch(() => {});
            }
          } catch {
            // Ignore when no src is loaded
          }
        }
        void ensureVoicesLoaded();
      }
    },

    stop(): void {
      if (activeTtsFetchAbort) {
        activeTtsFetchAbort.abort();
        activeTtsFetchAbort = null;
      }
      if (currentAbort) {
        currentAbort.abort();
        currentAbort = null;
      }
      if (sharedAudioElement) {
        sharedAudioElement.pause();
        sharedAudioElement.removeAttribute("src");
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
            window.speechSynthesis.cancel();
          }
        } catch {
          // Ignore
        }
      }
      setPlaying(false);
    },

    async playBeep(): Promise<void> {
      if (!unlocked) return;
      await beepFn();
    },

    async playClipTest(lang: Lang): Promise<boolean> {
      if (!hasPrebakedAudioPack(lang)) return false;
      const controller = new AbortController();
      return playUrl(buildAudioClipUrl(lang, "purpose.ask__0.mp3"), controller.signal);
    },

    async waitForQuiet(postSpeechGapMs: number = POST_SPEECH_GUARD_MS): Promise<void> {
      while (playing) {
        await new Promise<void>((resolve) => {
          playingWaiters.push(resolve);
        });
      }
      if (lastEndedTimestamp > 0 && postSpeechGapMs > 0) {
        const sinceEnd = Date.now() - lastEndedTimestamp;
        if (sinceEnd < postSpeechGapMs) {
          await new Promise<void>((resolve) => setTimeout(resolve, postSpeechGapMs - sinceEnd));
        }
      }
    },

    async speak(
      lang: Lang,
      key: string,
      params?: Record<string, string | number>,
    ): Promise<boolean> {
      if (!unlocked) {
        return false;
      }

      if (currentAbort) {
        currentAbort.abort();
      }
      if (sharedAudioElement) {
        sharedAudioElement.pause();
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
            window.speechSynthesis.cancel();
          }
        } catch {
          // Ignore
        }
      }

      const controller = new AbortController();
      currentAbort = controller;
      const { signal } = controller;

      callbacks.onBeforePlay?.();
      setPlaying(true);

      const template = getRawTemplate(lang, key);
      if (!template) {
        if (currentAbort === controller) {
          currentAbort = null;
          setPlaying(false);
        }
        return false;
      }

      const fullSentence = formatTemplate(template, params);
      const plan = buildPlaybackPlan(lang, key, params);
      let needsLargerText = false;

      try {
        for (let i = 0; i < plan.length; i += 1) {
          if (signal.aborted) return false;
          const step = plan[i];

          if (step.kind === "fixedClip") {
            const clipPlayed = step.clipUrl ? await playUrl(step.clipUrl, signal) : false;
            if (!clipPlayed && !signal.aborted) {
              if (i === 0 && (await hasVoice(lang))) {
                const wholeOk = await speakBrowser(fullSentence, lang, signal);
                if (wholeOk) {
                  break;
                }
              }
              let fallbackOk = await speakBrowser(step.fallbackText, lang, signal);
              if (!fallbackOk && !signal.aborted) {
                const cloudBlob = await fetchCloud(step.fallbackText, lang, 5_000, signal);
                if (cloudBlob && !signal.aborted) {
                  fallbackOk = await playBlob(cloudBlob, signal);
                }
              }
              if (!fallbackOk && !signal.aborted) {
                needsLargerText = true;
              }
            }
          } else if (step.kind === "digitClip") {
            const clipPlayed = step.clipUrl ? await playUrl(step.clipUrl, signal) : false;
            if (!clipPlayed && !signal.aborted) {
              const fallbackOk = await speakBrowser(step.fallbackText, lang, signal);
              if (!fallbackOk && !signal.aborted) {
                needsLargerText = true;
              }
            }
          } else if (step.kind === "dynamicValue") {
            let spoken = false;
            // For amount-like numbers without an OS regional voice, play digit MP3 clips FIRST
            // so amounts remain audible 100% offline even on devices missing te-IN / hi-IN TTS packs!
            if (step.isAmountLike && !(await hasVoice(lang))) {
              spoken = await playDigitsFallback(step.value, lang, signal);
            }
            if (!spoken && !signal.aborted && (await hasVoice(lang))) {
              spoken = await speakBrowser(step.value, lang, signal);
            }
            if (!spoken && !signal.aborted) {
              const cloudBlob = await fetchCloud(step.value, lang, 5_000, signal);
              if (cloudBlob && !signal.aborted) {
                spoken = await playBlob(cloudBlob, signal);
              }
            }
            if (!spoken && !signal.aborted && step.isAmountLike) {
              spoken = await playDigitsFallback(step.value, lang, signal);
            }
            if (!spoken && !signal.aborted) {
              // Flag visual-enlarge fallback cleanly without pretending audio succeeded
              needsLargerText = true;
            }
          }
        }

        if (!signal.aborted) {
          callbacks.onVisualFallbackChange?.(needsLargerText);
          return !needsLargerText;
        }
        return false;
      } finally {
        if (currentAbort === controller) {
          currentAbort = null;
          setPlaying(false);
        }
      }
    },

    async speakText(lang: Lang, text: string): Promise<boolean> {
      const clean = text.trim();
      if (!unlocked || !clean) {
        return false;
      }

      if (currentAbort) {
        currentAbort.abort();
      }
      if (sharedAudioElement) {
        sharedAudioElement.pause();
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
            window.speechSynthesis.cancel();
          }
        } catch {
          // Ignore
        }
      }

      const controller = new AbortController();
      currentAbort = controller;
      const { signal } = controller;

      callbacks.onBeforePlay?.();
      setPlaying(true);

      try {
        let spoken = false;
        if (await hasVoice(lang)) {
          spoken = await speakBrowser(clean, lang, signal);
        }
        if (!spoken && !signal.aborted) {
          const cloudBlob = await fetchCloud(clean, lang, 5_000, signal);
          if (cloudBlob && !signal.aborted) {
            spoken = await playBlob(cloudBlob, signal);
          }
        }
        if (!signal.aborted) {
          callbacks.onVisualFallbackChange?.(!spoken);
          return spoken;
        }
        return false;
      } finally {
        if (currentAbort === controller) {
          currentAbort = null;
          setPlaying(false);
        }
      }
    },

    async speakBuddyReply(
      lang: Lang,
      text: string,
      options: SpeakBuddyReplyOptions = {},
    ): Promise<BuddyTtsResult> {
      const spokenClean = truncateForTts(prepareTextForTts(text, lang), 280);
      if (!unlocked || !spokenClean) {
        return { played: false, provider: "text-fallback" };
      }

      // Abort any prior in-flight /api/speak call to respect ElevenLabs Free-tier 2-concurrent limit
      if (activeTtsFetchAbort) {
        activeTtsFetchAbort.abort();
        activeTtsFetchAbort = null;
      }
      if (currentAbort) {
        currentAbort.abort();
      }
      if (sharedAudioElement) {
        sharedAudioElement.pause();
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
            window.speechSynthesis.cancel();
          }
        } catch {
          // Ignore
        }
      }

      const controller = new AbortController();
      currentAbort = controller;
      const { signal } = controller;

      callbacks.onBeforePlay?.();
      setPlaying(true);

      const offlineSim = isSimulatedOffline();
      const useElevenLabs = Boolean(options.useElevenLabs) && !offlineSim && lang !== "ta";
      const cacheKey = `${lang}:${spokenClean}`;
      let fallbackReason: string | undefined = offlineSim ? "OFFLINE_SIMULATED" : undefined;

      try {
        if (useElevenLabs) {
          let blob = getCachedBuddyBlob(cacheKey);
          if (!blob) {
            const endpoint = options.endpoint ?? "/api/speak";
            const timeoutMs = options.timeoutMs ?? 8_000;
            const fetchAbort = new AbortController();
            activeTtsFetchAbort = fetchAbort;
            const onOuterAbort = () => fetchAbort.abort();
            signal.addEventListener("abort", onOuterAbort, { once: true });
            const timer = setTimeout(() => fetchAbort.abort(), timeoutMs);
            try {
              const res = await fetch(endpoint, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ text: spokenClean, lang }),
                signal: fetchAbort.signal,
              });
              if (res.ok && (res.headers.get("content-type") ?? "").includes("audio")) {
                const fetched = await res.blob();
                if (fetched.size > 0) {
                  blob = fetched;
                  putCachedBuddyBlob(cacheKey, blob);
                }
              } else {
                fallbackReason = `UPSTREAM_${res.status}`;
                try {
                  const errJson = (await res.json()) as { reason?: unknown };
                  if (
                    typeof errJson?.reason === "string" &&
                    /^(KEY_NOT_SET|UPSTREAM_\d{3}|TIMEOUT|TTS_UNAVAILABLE)$/.test(errJson.reason)
                  ) {
                    fallbackReason = errJson.reason;
                  }
                } catch {
                  // Keep UPSTREAM_<status>
                }
              }
            } catch (err) {
              fallbackReason =
                err instanceof Error && err.name === "AbortError" ? "TIMEOUT" : "TTS_UNAVAILABLE";
            } finally {
              clearTimeout(timer);
              signal.removeEventListener("abort", onOuterAbort);
              if (activeTtsFetchAbort === fetchAbort) {
                activeTtsFetchAbort = null;
              }
            }
          }

          if (blob && !signal.aborted) {
            const ok = await playBlob(blob, signal);
            if (ok) {
              callbacks.onVisualFallbackChange?.(false);
              return { played: true, provider: "elevenlabs" };
            }
          }
        }

        if (signal.aborted) {
          return { played: false, provider: "text-fallback", reason: fallbackReason };
        }

        // Strict guard: NEVER feed Telugu/Hindi script into an English OS voice!
        let spoken = false;
        const hasMatchingOsVoice = await hasVoice(lang);
        if (hasMatchingOsVoice) {
          spoken = await speakBrowser(spokenClean, lang, signal);
        } else if (!fallbackReason) {
          fallbackReason = "NO_OS_VOICE";
        }
        if (!signal.aborted) {
          callbacks.onVisualFallbackChange?.(!spoken);
          return {
            played: spoken,
            provider: spoken ? "browser" : "text-fallback",
            reason: spoken ? undefined : fallbackReason ?? (hasMatchingOsVoice ? "TTS_UNAVAILABLE" : "NO_OS_VOICE"),
          };
        }
        return { played: false, provider: "text-fallback", reason: fallbackReason };
      } finally {
        if (currentAbort === controller) {
          currentAbort = null;
          setPlaying(false);
        }
      }
    },
  };
}
