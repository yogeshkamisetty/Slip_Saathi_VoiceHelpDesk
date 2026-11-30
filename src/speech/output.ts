import { speak as apiSpeak } from "../api";
import { DIGIT_WORDS, formatTemplate, getRawTemplate, splitTemplateAtPlaceholders } from "../i18n";
import type { Lang } from "../types";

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

export const POST_SPEECH_GUARD_MS = 250;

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

  for (let index = 0; index < fixedParts.length; index += 1) {
    const fixedText = fixedParts[index]?.trim() ?? "";
    if (fixedText.length > 0) {
      steps.push({
        kind: "fixedClip",
        clipUrl: `/audio/${lang}/${key}__${index}.mp3`,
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
            clipUrl: `/audio/${lang}/digit_${digitChar}.mp3`,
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
}

const LOCALE_BCP47: Record<Lang, string> = {
  en: "en-IN",
  hi: "hi-IN",
  te: "te-IN",
  ta: "ta-IN",
};

// Single reusable Audio element & AudioContext unlocked on first user tap
let sharedAudioElement: HTMLAudioElement | null = null;
let sharedAudioContext: AudioContext | null = null;
let voicesLoadedPromise: Promise<SpeechSynthesisVoice[]> | null = null;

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

export async function playShortTurnBeep(): Promise<void> {
  const ctx = getOrCreateSharedAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    await new Promise<void>((resolve) => {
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
      osc.onended = () => resolve();
      osc.start(now);
      osc.stop(now + 0.095);
    });
  } catch {
    // Ignore Web Audio policy restrictions when unactivated
  }
}

async function ensureVoicesLoaded(): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return [];
  }
  const immediate = window.speechSynthesis.getVoices();
  if (immediate.length > 0) {
    return immediate;
  }
  if (!voicesLoadedPromise) {
    voicesLoadedPromise = new Promise<SpeechSynthesisVoice[]>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        window.speechSynthesis.removeEventListener("voiceschanged", onChanged);
        resolve(window.speechSynthesis.getVoices());
      };
      const onChanged = () => finish();
      window.speechSynthesis.addEventListener("voiceschanged", onChanged);
      window.setTimeout(finish, 700);
    });
  }
  return voicesLoadedPromise;
}

async function findBrowserVoiceForLang(lang: Lang): Promise<SpeechSynthesisVoice | null> {
  const voices = await ensureVoicesLoaded();
  if (voices.length === 0) return null;
  const exact = LOCALE_BCP47[lang].toLowerCase();
  return (
    voices.find((v) => v.lang.toLowerCase() === exact) ??
    voices.find((v) => v.lang.toLowerCase().startsWith(lang)) ??
    null
  );
}

function defaultPlayAudioUrl(url: string, signal: AbortSignal): Promise<boolean> {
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

function speakSingleSentence(
  sentence: string,
  voice: SpeechSynthesisVoice,
  lang: Lang,
  signal: AbortSignal,
): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    if (signal.aborted) {
      resolve(false);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(sentence);
    utterance.voice = voice;
    utterance.lang = voice.lang || LOCALE_BCP47[lang];
    utterance.rate = 0.88;

    const onAbort = () => {
      window.speechSynthesis.cancel();
      resolve(false);
    };
    signal.addEventListener("abort", onAbort, { once: true });

    utterance.onend = () => {
      signal.removeEventListener("abort", onAbort);
      resolve(true);
    };
    utterance.onerror = () => {
      signal.removeEventListener("abort", onAbort);
      resolve(false);
    };

    try {
      // Always call cancel() before each speak() per V2
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utterance);
    } catch {
      signal.removeEventListener("abort", onAbort);
      resolve(false);
    }
  });
}

async function defaultSpeakWithBrowserVoice(
  text: string,
  lang: Lang,
  signal: AbortSignal,
): Promise<boolean> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return false;
  }
  const voice = await findBrowserVoiceForLang(lang);
  if (!voice) {
    return false;
  }

  // Speak long text sentence by sentence so Chrome never truncates utterances
  const sentences = splitIntoSentences(text);
  for (const sentence of sentences) {
    if (signal.aborted) return false;
    const ok = await speakSingleSentence(sentence, voice, lang, signal);
    if (!ok) return false;
  }
  return true;
}

async function defaultFetchCloudTts(
  text: string,
  lang: Lang,
  timeoutMs: number,
  signal: AbortSignal,
): Promise<Blob | null> {
  try {
    return await apiSpeak(text.slice(0, 200), lang, timeoutMs, signal);
  } catch {
    return null;
  }
}

export interface VoiceOutputController {
  readonly isUnlocked: boolean;
  readonly isPlaying: boolean;
  readonly lastEndedAt: number;
  unlock(): void;
  stop(): void;
  playBeep(): Promise<void>;
  waitForQuiet(postSpeechGapMs?: number): Promise<void>;
  speak(lang: Lang, key: string, params?: Record<string, string | number>): Promise<boolean>;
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

  const playUrl = deps.playAudioUrl ?? defaultPlayAudioUrl;
  const playBlob = deps.playBlob ?? defaultPlayBlob;
  const speakBrowser = deps.speakWithBrowserVoice ?? defaultSpeakWithBrowserVoice;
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
    let allPlayed = true;
    for (const d of digits) {
      if (signal.aborted) return false;
      const ok = await playUrl(`/audio/${lang}/digit_${d}.mp3`, signal);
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
        getOrCreateSharedAudio();
        getOrCreateSharedAudioContext();
        void ensureVoicesLoaded();
      }
    },

    stop(): void {
      if (currentAbort) {
        currentAbort.abort();
        currentAbort = null;
      }
      if (sharedAudioElement) {
        sharedAudioElement.pause();
        sharedAudioElement.removeAttribute("src");
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      setPlaying(false);
    },

    async playBeep(): Promise<void> {
      if (!unlocked) return;
      await beepFn();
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

      // Single audio queue: cancel any active clip, speechSynthesis, or cloud fetch first
      if (currentAbort) {
        currentAbort.abort();
      }
      if (sharedAudioElement) {
        sharedAudioElement.pause();
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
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
            const clipPlayed = await playUrl(step.clipUrl, signal);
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
            const clipPlayed = await playUrl(step.clipUrl, signal);
            if (!clipPlayed && !signal.aborted) {
              const fallbackOk = await speakBrowser(step.fallbackText, lang, signal);
              if (!fallbackOk && !signal.aborted) {
                needsLargerText = true;
              }
            }
          } else if (step.kind === "dynamicValue") {
            let spoken = false;
            if (await hasVoice(lang)) {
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
              needsLargerText = true;
            }
          }
        }

        if (!signal.aborted) {
          callbacks.onVisualFallbackChange?.(needsLargerText);
          return true;
        }
        return false;
      } finally {
        if (currentAbort === controller) {
          currentAbort = null;
          setPlaying(false);
        }
      }
    },
  };
}
