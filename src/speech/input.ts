import { parseDigits } from "../logic/parser";
import type { Lang } from "../types";
import { playShortTurnBeep, POST_SPEECH_GUARD_MS } from "./output";
import {
  defaultBrowserSpeechProvider,
  getBcp47ForLang,
  type BrowserSpeechAlternative,
  type BrowserSpeechErrorEvent,
  type BrowserSpeechEvent,
  type BrowserSpeechRecognitionConstructor,
  type BrowserSpeechRecognitionInstance,
  type BrowserSpeechResult,
  type SpeechProvider,
} from "./provider";

export type {
  BrowserSpeechAlternative,
  BrowserSpeechErrorEvent,
  BrowserSpeechEvent,
  BrowserSpeechRecognitionConstructor,
  BrowserSpeechRecognitionInstance,
  BrowserSpeechResult,
  SpeechProvider,
};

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
  /** Default false: do NOT silently downgrade te-IN / hi-IN to en-IN. */
  allowEnglishFallback?: boolean;
  onInterim?: (text: string) => void;
  onState?: (state: ListenState) => void;
}

export interface ListenResult {
  alternatives: string[];
  engine: "browser" | "cloud";
}

export type SpeechFailureCode =
  | "insecure-context"
  | "no-speech"
  | "audio-capture"
  | "not-allowed"
  | "network"
  | "aborted"
  | "low-confidence"
  | "language-not-supported"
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
  return getBcp47ForLang(lang);
}

export interface BrowserSpeechEngineDeps {
  provider?: SpeechProvider;
  isSecureContext?: boolean;
  getConstructor?: () => BrowserSpeechRecognitionConstructor | null;
  waitForOutputQuiet?: () => Promise<void>;
  playBeep?: () => Promise<void>;
  onNotice?: (noticeKey: string) => void;
  /** Opt-in only: do NOT force Chromium `processLocally=true` unless language packs are installed. */
  preferOnDevice?: boolean;
  startupWatchdogMs?: number;
  noSpeechTimeoutMs?: number;
  maxTurnTimeoutMs?: number;
  cancelTimeoutMs?: number;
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
  const provider = deps.provider ?? defaultBrowserSpeechProvider;
  const startupWatchdogMs = deps.startupWatchdogMs ?? 6_000;
  const noSpeechMs = deps.noSpeechTimeoutMs ?? 8_000;
  const maxTurnMs = deps.maxTurnTimeoutMs ?? 12_000;
  const cancelTimeoutMs = deps.cancelTimeoutMs ?? 800;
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
    deps.getConstructor ? deps.getConstructor() : provider.getConstructor();

  /**
   * Cancels any active recognition and waits for `onend` — bounded by `cancelTimeoutMs`
   * so a browser that fails to emit `onend` after `abort()` can NEVER deadlock future mic taps.
   */
  const cancelCurrentInternal = async (): Promise<void> => {
    const instance = activeInstance;
    if (instance) {
      try {
        instance.abort();
      } catch {
        // Ignore abort errors
      }
    }
    const pendingEnd = activeEndPromise;
    if (pendingEnd) {
      await new Promise<void>((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(() => {
          if (activeInstance === instance) activeInstance = null;
          if (activeEndPromise === pendingEnd) activeEndPromise = null;
          done();
        }, cancelTimeoutMs);
        void pendingEnd.then(done, done);
      });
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
    if (activeInstance || activeEndPromise) {
      await cancelCurrentInternal();
    }
    if (cancelRequested || params.generation !== turnGeneration) {
      return { kind: "cancelled" };
    }

    if (deps.waitForOutputQuiet) {
      await deps.waitForOutputQuiet();
    }
    if (cancelRequested || params.generation !== turnGeneration) {
      return { kind: "cancelled" };
    }

    const recognition = new params.Ctor();
    recognition.lang = params.locale;
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 3;

    // Do NOT force `recognition.processLocally = true` by default!
    // In Chromium 135+, forcing processLocally without installed en-IN / hi-IN / te-IN
    // on-device language packs causes Chrome to hang in "starting" or fail all 3 languages.
    if (deps.preferOnDevice && provider.supportsOnDeviceHint) {
      try {
        recognition.processLocally = true;
      } catch {
        // Ignore unsupported setter
      }
    }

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
      let timeoutStopped = false;
      let audioStarted = false;

      let startupTimer: ReturnType<typeof setTimeout> | undefined;
      let noSpeechTimer: ReturnType<typeof setTimeout> | undefined;
      let maxTurnTimer: ReturnType<typeof setTimeout> | undefined;
      let forceFinalizeTimer: ReturnType<typeof setTimeout> | undefined;

      const clearStartupTimer = () => {
        if (startupTimer !== undefined) {
          clearTimeout(startupTimer);
          startupTimer = undefined;
        }
      };

      const clearNoSpeechTimer = () => {
        if (noSpeechTimer !== undefined) {
          clearTimeout(noSpeechTimer);
          noSpeechTimer = undefined;
        }
      };

      const clearTimers = () => {
        clearStartupTimer();
        clearNoSpeechTimer();
        if (maxTurnTimer !== undefined) {
          clearTimeout(maxTurnTimer);
          maxTurnTimer = undefined;
        }
        if (forceFinalizeTimer !== undefined) {
          clearTimeout(forceFinalizeTimer);
          forceFinalizeTimer = undefined;
        }
      };

      const stopWithHardFallback = () => {
        if (settled) return;
        try {
          recognition.stop();
        } catch {
          finalizeOnce();
          return;
        }
        // Guarantee the spinner can NEVER hang forever if Chrome fails to emit `onend`.
        if (forceFinalizeTimer !== undefined) clearTimeout(forceFinalizeTimer);
        forceFinalizeTimer = setTimeout(() => {
          if (!settled) {
            try {
              recognition.abort();
            } catch {
              // Ignore abort errors
            }
            finalizeOnce();
          }
        }, 500);
      };

      const startNoSpeechTimer = () => {
        clearNoSpeechTimer();
        noSpeechTimer = setTimeout(() => {
          timedOutNoSpeech = true;
          timeoutStopped = true;
          stopWithHardFallback();
        }, noSpeechMs);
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

        // Preserve interim transcript if turn ended with no-speech, timeout-triggered abort, or null error!
        const recoverableError =
          rawErrorCode === null ||
          rawErrorCode === "no-speech" ||
          (rawErrorCode === "aborted" && timeoutStopped);
        if (lastInterimText.length > 0 && recoverableError) {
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

      // Delay speech timeout until `onaudiostart` so permission dialogs don't burn listening time!
      startupTimer = setTimeout(() => {
        if (!audioStarted && !settled) {
          timeoutStopped = true;
          timedOutNoSpeech = true;
          stopWithHardFallback();
        }
      }, startupWatchdogMs);

      // Clear the "starting" spinner as soon as Chrome activates the recognition service
      recognition.onstart = () => {
        if (!cancelRequested && params.generation === turnGeneration && !settled) {
          params.onState?.("listening");
        }
      };

      recognition.onaudiostart = () => {
        audioStarted = true;
        clearStartupTimer();
        startNoSpeechTimer();
        if (!cancelRequested && params.generation === turnGeneration) {
          params.onState?.("listening");
        }
      };

      recognition.onspeechstart = () => {
        audioStarted = true;
        clearStartupTimer();
        clearNoSpeechTimer();
        if (!cancelRequested && params.generation === turnGeneration) {
          params.onState?.("speechDetected");
        }
      };

      recognition.onresult = (event: BrowserSpeechEvent) => {
        clearStartupTimer();
        clearNoSpeechTimer();
        if (!event.results || event.results.length === 0) return;

        // Take alternatives ONLY from the latest result; never join cumulative Android events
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

      recognition.onend = () => {
        finalizeOnce();
      };

      maxTurnTimer = setTimeout(() => {
        timeoutStopped = true;
        stopWithHardFallback();
      }, maxTurnMs);

      try {
        recognition.start();
      } catch {
        rawErrorCode = "start-failed";
        finalizeOnce();
      }
    });
  };

/**
 * Prefers candidate containing target Indic script (Telugu or Devanagari) when maxAlternatives > 1.
 */
function orderAlternativesForLocale(alternatives: string[], locale: string): string[] {
  if (alternatives.length <= 1) return alternatives;
  const pattern = locale.startsWith("te")
    ? /[\u0C00-\u0C7F]/
    : locale.startsWith("hi")
      ? /[\u0900-\u097F]/
      : null;
  if (!pattern) return alternatives;
  const matching = alternatives.filter((a) => pattern.test(a));
  const others = alternatives.filter((a) => !pattern.test(a));
  return matching.length > 0 ? [...matching, ...others] : alternatives;
}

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
        return orderAlternativesForLocale(outcome.alternatives, locale);
      }

      const code = outcome.rawError;

      if (code === "language-not-supported") {
        if (options.allowEnglishFallback && !retriedLangFallback && locale !== "en-IN") {
          retriedLangFallback = true;
          locale = "en-IN";
          deps.onNotice?.("error.langFallback");
          continue;
        }
        options.onState?.("error");
        throw new SpeechInputFailure({
          code: "language-not-supported",
          messageKey: "ui.langNotSupported",
          offerRetry: true,
          showButtons: true,
        });
      }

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
      if (activeInstance || activeEndPromise) {
        cancelRequested = true;
        await cancelCurrentInternal();
      }

      cancelRequested = false;
      turnGeneration += 1;
      const myGeneration = turnGeneration;

      if (!checkSecure()) {
        options.onState?.("error");
        throw new SpeechInputFailure({
          code: "insecure-context",
          messageKey: "ui.useChrome",
          showButtons: true,
          openTestMode: true,
        });
      }

      const Ctor = getCtor();
      if (!Ctor) {
        options.onState?.("error");
        throw new SpeechInputFailure({
          code: "unsupported",
          messageKey: "ui.useChrome",
          openTestMode: true,
          showButtons: true,
        });
      }

      const targetLocale = resolveSpeechInputLocale(options.lang, options.expect);
      const firstAlternatives = await listenWithRetries(Ctor, targetLocale, myGeneration, options);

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

export interface SpeechRecognitionEngine {
  readonly isSupported: boolean;
  readonly isActive: boolean;
  listen(options: ListenOptions): Promise<ListenResult>;
  cancel(): Promise<void>;
  checkPermission(): Promise<"granted" | "denied" | "prompt" | "unknown">;
}

export { POST_SPEECH_GUARD_MS };
