import { parseDigits } from "../logic/parser";
import type { Lang } from "../types";
import { playShortTurnBeep, POST_SPEECH_GUARD_MS } from "./output";

export type ListenExpectType =
  | "language"
  | "purpose"
  | "yesno"
  | "digits"
  | "name"
  | "amount"
  | "notes"
  | "free";

export type ListenState =
  | "idle"
  | "starting"
  | "listening"
  | "speechDetected"
  | "processing"
  | "error";

export interface ListenOptions {
  lang: Lang;
  expect: ListenExpectType;
  digitsNeeded?: number;
  onInterim?: (text: string) => void;
  onState?: (state: ListenState) => void;
}

export interface ListenResult {
  alternatives: string[];
  engine: "browser" | "cloud";
}

export type SpeechFailureCode =
  | "no-speech"
  | "audio-capture"
  | "not-allowed"
  | "network"
  | "aborted"
  | "low-confidence"
  | "unsupported";

export class SpeechInputFailure extends Error {
  readonly code: SpeechFailureCode;
  readonly messageKey: string;
  readonly offerRetry: boolean;
  readonly showButtons: boolean;
  readonly showAllowMicGuide: boolean;
  readonly openTestMode: boolean;
  readonly cancelled: boolean;

  constructor(params: {
    code: SpeechFailureCode;
    messageKey: string;
    offerRetry?: boolean;
    showButtons?: boolean;
    showAllowMicGuide?: boolean;
    openTestMode?: boolean;
    cancelled?: boolean;
  }) {
    super(params.messageKey);
    this.name = "SpeechInputFailure";
    this.code = params.code;
    this.messageKey = params.messageKey;
    this.offerRetry = Boolean(params.offerRetry);
    this.showButtons = Boolean(params.showButtons);
    this.showAllowMicGuide = Boolean(params.showAllowMicGuide);
    this.openTestMode = Boolean(params.openTestMode);
    this.cancelled = Boolean(params.cancelled);
  }
}

export interface BrowserSpeechAlternative {
  readonly transcript: string;
  readonly confidence?: number;
}

export interface BrowserSpeechResult {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: BrowserSpeechAlternative;
}

export interface BrowserSpeechEvent {
  readonly resultIndex?: number;
  readonly results: {
    readonly length: number;
    [index: number]: BrowserSpeechResult;
  };
}

export interface BrowserSpeechErrorEvent {
  readonly error: string;
}

export interface BrowserSpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onaudiostart?: (() => void) | null;
  onspeechstart?: (() => void) | null;
  onresult: ((event: BrowserSpeechEvent) => void) | null;
  onerror: ((event: BrowserSpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export type BrowserSpeechRecognitionConstructor = new () => BrowserSpeechRecognitionInstance;

export interface SpeechRecognitionEngine {
  readonly isSupported: boolean;
  readonly isActive: boolean;
  listen(options: ListenOptions): Promise<ListenResult>;
  cancel(): Promise<void>;
  checkPermission(): Promise<"granted" | "denied" | "prompt" | "unknown">;
}

const LOCALE_BY_LANG: Record<Lang, string> = {
  en: "en-IN",
  hi: "hi-IN",
  te: "te-IN",
  ta: "ta-IN",
};

/**
 * 'language' and 'name' turns ALWAYS use en-IN; others use the selected language locale.
 */
export function resolveSpeechInputLocale(
  lang: Lang,
  expectOrStep: ListenExpectType | string,
): string {
  if (expectOrStep === "language" || expectOrStep === "name" || expectOrStep === "start") {
    return "en-IN";
  }
  return LOCALE_BY_LANG[lang] ?? "en-IN";
}

export interface BrowserSpeechEngineDeps {
  isSecureContext?: boolean;
  getConstructor?: () => BrowserSpeechRecognitionConstructor | null;
  waitForOutputQuiet?: () => Promise<void>;
  playBeep?: () => Promise<void>;
  onNotice?: (noticeKey: string) => void;
  noSpeechTimeoutMs?: number;
  maxTurnTimeoutMs?: number;
}

function defaultGetConstructor(): BrowserSpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: BrowserSpeechRecognitionConstructor;
    webkitSpeechRecognition?: BrowserSpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export async function queryMicrophonePermission(): Promise<
  "granted" | "denied" | "prompt" | "unknown"
> {
  if (
    typeof navigator === "undefined" ||
    !navigator.permissions ||
    typeof navigator.permissions.query !== "function"
  ) {
    return "unknown";
  }
  try {
    const status = await navigator.permissions.query({
      name: "microphone" as PermissionName,
    });
    return status.state;
  } catch {
    return "unknown";
  }
}

export function createBrowserSpeechEngine(
  deps: BrowserSpeechEngineDeps = {},
): SpeechRecognitionEngine {
  const noSpeechMs = deps.noSpeechTimeoutMs ?? 8_000;
  const maxTurnMs = deps.maxTurnTimeoutMs ?? 12_000;
  const playBeep = deps.playBeep ?? playShortTurnBeep;

  let activeInstance: BrowserSpeechRecognitionInstance | null = null;
  let activeEndPromise: Promise<void> | null = null;
  let cancelRequested = false;
  let turnGeneration = 0;

  const checkSecure = (): boolean => {
    if (deps.isSecureContext !== undefined) return deps.isSecureContext;
    return typeof window !== "undefined" ? Boolean(window.isSecureContext) : false;
  };

  const getCtor = (): BrowserSpeechRecognitionConstructor | null =>
    deps.getConstructor ? deps.getConstructor() : defaultGetConstructor();

  const cancelCurrentInternal = async (): Promise<void> => {
    if (activeInstance) {
      try {
        activeInstance.abort();
      } catch {
        // Ignore abort errors
      }
    }
    if (activeEndPromise) {
      await activeEndPromise;
    }
  };

  const runSingleRecognitionAttempt = async (params: {
    Ctor: BrowserSpeechRecognitionConstructor;
    locale: string;
    generation: number;
    onInterim?: (text: string) => void;
    onState?: (state: ListenState) => void;
  }): Promise<
    | { kind: "ok"; alternatives: string[]; confidences: (number | undefined)[] }
    | { kind: "error"; rawError: string }
    | { kind: "cancelled" }
  > => {
    // Rule 1: Never call start() while one is active — cancel old one and wait for its onend
    if (activeInstance || activeEndPromise) {
      await cancelCurrentInternal();
    }
    if (cancelRequested || params.generation !== turnGeneration) {
      return { kind: "cancelled" };
    }

    // Rule 9: Never start listening while audio plays; wait 250 ms after it ends
    if (deps.waitForOutputQuiet) {
      await deps.waitForOutputQuiet();
    }
    if (cancelRequested || params.generation !== turnGeneration) {
      return { kind: "cancelled" };
    }

    // Rule 1: Create a brand NEW recognition object for every turn
    const recognition = new params.Ctor();
    recognition.lang = params.locale;
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 3;

    activeInstance = recognition;
    params.onState?.("starting");

    let resolveEnd!: () => void;
    const endPromise = new Promise<void>((resolve) => {
      resolveEnd = resolve;
    });
    activeEndPromise = endPromise;

    return new Promise((resolveAttempt) => {
      let settled = false;
      let latestFinalAlternatives: string[] | null = null;
      let latestFinalConfidences: (number | undefined)[] = [];
      let lastInterimText = "";
      let rawErrorCode: string | null = null;
      let timedOutNoSpeech = false;

      let noSpeechTimer: ReturnType<typeof setTimeout> | undefined;
      let maxTurnTimer: ReturnType<typeof setTimeout> | undefined;

      const clearTimers = () => {
        if (noSpeechTimer !== undefined) {
          clearTimeout(noSpeechTimer);
          noSpeechTimer = undefined;
        }
        if (maxTurnTimer !== undefined) {
          clearTimeout(maxTurnTimer);
          maxTurnTimer = undefined;
        }
      };

      const clearNoSpeechTimer = () => {
        if (noSpeechTimer !== undefined) {
          clearTimeout(noSpeechTimer);
          noSpeechTimer = undefined;
        }
      };

      const finalizeOnce = () => {
        if (settled) return;
        settled = true;
        clearTimers();
        if (activeInstance === recognition) {
          activeInstance = null;
        }
        if (activeEndPromise === endPromise) {
          activeEndPromise = null;
        }
        resolveEnd();

        if (cancelRequested || params.generation !== turnGeneration) {
          params.onState?.("idle");
          resolveAttempt({ kind: "cancelled" });
          return;
        }

        if (latestFinalAlternatives && latestFinalAlternatives.length > 0) {
          params.onState?.("processing");
          resolveAttempt({
            kind: "ok",
            alternatives: latestFinalAlternatives,
            confidences: latestFinalConfidences,
          });
          return;
        }

        // Rule 3: If the turn ends with only interim text, return the last interim text
        if (lastInterimText.length > 0 && !rawErrorCode) {
          params.onState?.("processing");
          resolveAttempt({
            kind: "ok",
            alternatives: [lastInterimText],
            confidences: [undefined],
          });
          return;
        }

        const effectiveError = rawErrorCode ?? (timedOutNoSpeech ? "no-speech" : "no-speech");
        resolveAttempt({ kind: "error", rawError: effectiveError });
      };

      recognition.onaudiostart = () => {
        if (!cancelRequested && params.generation === turnGeneration) {
          params.onState?.("listening");
        }
      };

      recognition.onspeechstart = () => {
        clearNoSpeechTimer();
        if (!cancelRequested && params.generation === turnGeneration) {
          params.onState?.("speechDetected");
        }
      };

      recognition.onresult = (event: BrowserSpeechEvent) => {
        clearNoSpeechTimer();
        if (!event.results || event.results.length === 0) return;

        // Rule 3: Take alternatives ONLY from the latest result; never join across events
        const latest = event.results[event.results.length - 1];
        if (!latest || latest.length === 0) return;

        if (!latest.isFinal) {
          const interim = (latest[0]?.transcript ?? "").trim();
          if (interim) {
            lastInterimText = interim;
            params.onInterim?.(interim);
          }
          return;
        }

        const alts: string[] = [];
        const confs: (number | undefined)[] = [];
        const count = Math.min(3, latest.length);
        for (let i = 0; i < count; i += 1) {
          const text = (latest[i]?.transcript ?? "").trim();
          if (text) {
            alts.push(text);
            confs.push(latest[i]?.confidence);
          }
        }
        if (alts.length > 0) {
          latestFinalAlternatives = alts;
          latestFinalConfidences = confs;
        }
      };

      recognition.onerror = (event: BrowserSpeechErrorEvent) => {
        rawErrorCode = event?.error || "unknown";
      };

      // Rule 6: Resolve or reject exactly once; ALWAYS finish on onend
      recognition.onend = () => {
        finalizeOnce();
      };

      // Rule 5: Stop after 8 s with no speech, and after 12 s in any case
      noSpeechTimer = setTimeout(() => {
        timedOutNoSpeech = true;
        try {
          recognition.stop();
        } catch {
          // Ignore stop errors
        }
      }, noSpeechMs);

      maxTurnTimer = setTimeout(() => {
        try {
          recognition.stop();
        } catch {
          // Ignore stop errors
        }
      }, maxTurnMs);

      try {
        recognition.start();
      } catch {
        rawErrorCode = "start-failed";
        finalizeOnce();
      }
    });
  };

  const listenWithRetries = async (
    Ctor: BrowserSpeechRecognitionConstructor,
    initialLocale: string,
    generation: number,
    options: ListenOptions,
  ): Promise<string[]> => {
    let locale = initialLocale;
    let retriedNetwork = false;
    let retriedLangFallback = false;

    while (true) {
      const outcome = await runSingleRecognitionAttempt({
        Ctor,
        locale,
        generation,
        onInterim: options.onInterim,
        onState: options.onState,
      });

      if (outcome.kind === "cancelled") {
        throw new SpeechInputFailure({
          code: "aborted",
          messageKey: "ui.mic.idle",
          cancelled: true,
        });
      }

      if (outcome.kind === "ok") {
        // Rule 10: If EVERY alternative has confidence > 0 and < 0.4, ask again (ignore 0)
        const allLowConfidence =
          outcome.confidences.length > 0 &&
          outcome.confidences.every((c) => typeof c === "number" && c > 0 && c < 0.4);

        if (allLowConfidence) {
          options.onState?.("error");
          throw new SpeechInputFailure({
            code: "low-confidence",
            messageKey: "error.askAgain",
            offerRetry: true,
          });
        }

        return outcome.alternatives;
      }

      const code = outcome.rawError;

      // Rule 6: language-not-supported -> switch to en-IN and say so
      if (code === "language-not-supported" && !retriedLangFallback && locale !== "en-IN") {
        retriedLangFallback = true;
        locale = "en-IN";
        deps.onNotice?.("error.langFallback");
        continue;
      }

      // Rule 6: network -> say internet is needed, retry once
      if (code === "network" && !retriedNetwork) {
        retriedNetwork = true;
        deps.onNotice?.("error.network");
        continue;
      }

      if (code === "aborted" && cancelRequested) {
        throw new SpeechInputFailure({
          code: "aborted",
          messageKey: "ui.mic.idle",
          cancelled: true,
        });
      }

      options.onState?.("error");

      if (code === "no-speech") {
        throw new SpeechInputFailure({
          code: "no-speech",
          messageKey: "error.noisy",
          offerRetry: true,
        });
      }

      if (code === "audio-capture") {
        throw new SpeechInputFailure({
          code: "audio-capture",
          messageKey: "error.noMic",
          showButtons: true,
        });
      }

      if (code === "not-allowed" || code === "service-not-allowed") {
        throw new SpeechInputFailure({
          code: "not-allowed",
          messageKey: "error.micBlocked",
          showButtons: true,
          showAllowMicGuide: true,
        });
      }

      if (code === "network") {
        throw new SpeechInputFailure({
          code: "network",
          messageKey: "error.network",
          showButtons: true,
          offerRetry: true,
        });
      }

      throw new SpeechInputFailure({
        code: "no-speech",
        messageKey: "error.noisy",
        offerRetry: true,
      });
    }
  };

  return {
    get isSupported(): boolean {
      return checkSecure() && getCtor() !== null;
    },

    get isActive(): boolean {
      return activeInstance !== null;
    },

    checkPermission: queryMicrophonePermission,

    async cancel(): Promise<void> {
      cancelRequested = true;
      turnGeneration += 1;
      await cancelCurrentInternal();
    },

    async listen(options: ListenOptions): Promise<ListenResult> {
      // Cancel any previous in-flight turn and wait for its onend before starting
      if (activeInstance || activeEndPromise) {
        cancelRequested = true;
        await cancelCurrentInternal();
      }

      cancelRequested = false;
      turnGeneration += 1;
      const myGeneration = turnGeneration;

      if (!checkSecure() || !getCtor()) {
        options.onState?.("error");
        throw new SpeechInputFailure({
          code: "unsupported",
          messageKey: "ui.useChrome",
          openTestMode: true,
          showButtons: true,
        });
      }

      const Ctor = getCtor()!;
      const targetLocale = resolveSpeechInputLocale(options.lang, options.expect);

      const firstAlternatives = await listenWithRetries(Ctor, targetLocale, myGeneration, options);

      // Rule 4: For 'digits', if parseDigits finds fewer than min(4, digitsNeeded) digits,
      // beep and listen once more, then join both (because older people pause while reading).
      if (options.expect === "digits" && !cancelRequested && myGeneration === turnGeneration) {
        const threshold = Math.min(4, options.digitsNeeded ?? 4);
        const parsedFirst = parseDigits(firstAlternatives, options.lang);
        if (parsedFirst.length < threshold) {
          await playBeep();
          if (!cancelRequested && myGeneration === turnGeneration) {
            try {
              const secondAlternatives = await listenWithRetries(
                Ctor,
                targetLocale,
                myGeneration,
                options,
              );
              const joinedPrimary = `${firstAlternatives[0]} ${secondAlternatives[0]}`.trim();
              const combined: string[] = [joinedPrimary];
              for (
                let i = 1;
                i < Math.max(firstAlternatives.length, secondAlternatives.length) &&
                combined.length < 3;
                i += 1
              ) {
                const left = firstAlternatives[i] ?? firstAlternatives[0];
                const right = secondAlternatives[i] ?? secondAlternatives[0];
                const candidate = `${left} ${right}`.trim();
                if (!combined.includes(candidate)) {
                  combined.push(candidate);
                }
              }
              options.onState?.("idle");
              return { alternatives: combined, engine: "browser" };
            } catch (err) {
              // If the user already spoke some digits on the first part and simply stopped speaking,
              // keep the first part rather than discarding what they said!
              if (
                err instanceof SpeechInputFailure &&
                err.code === "no-speech" &&
                parsedFirst.length > 0
              ) {
                options.onState?.("idle");
                return { alternatives: firstAlternatives, engine: "browser" };
              }
              throw err;
            }
          }
        }
      }

      options.onState?.("idle");
      return {
        alternatives: firstAlternatives,
        engine: "browser",
      };
    },
  };
}

export { POST_SPEECH_GUARD_MS };
