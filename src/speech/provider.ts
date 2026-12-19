import type { Lang } from "../types";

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
  processLocally?: boolean;
  onstart?: (() => void) | null;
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

export type SpeechProviderId = "browser-web-speech" | "bhashini" | "sarvam";

/**
 * Clean SpeechProvider abstraction so browser Web Speech API can later be swapped
 * or augmented with Indian-language providers (e.g. Bhashini or Sarvam AI) without
 * modifying voice wizard components.
 */
export interface SpeechProvider {
  readonly id: SpeechProviderId;
  readonly displayName: string;
  readonly supportsOnDeviceHint: boolean;
  isAvailable(): boolean;
  getConstructor(): BrowserSpeechRecognitionConstructor | null;
  isOnDeviceSupported(): boolean;
}

const LOCALE_MAP: Record<Lang, string> = {
  en: "en-IN",
  hi: "hi-IN",
  te: "te-IN",
  ta: "ta-IN",
};

export function getBcp47ForLang(lang: Lang): string {
  return LOCALE_MAP[lang] ?? "en-IN";
}

export function getBrowserSpeechConstructor(): BrowserSpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: BrowserSpeechRecognitionConstructor;
    webkitSpeechRecognition?: BrowserSpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function supportsChromiumOnDeviceHint(
  ctor: BrowserSpeechRecognitionConstructor | null,
): boolean {
  if (!ctor) return false;
  const proto = ctor.prototype as unknown as Record<string, unknown> | undefined;
  return Boolean(proto && "processLocally" in proto);
}

export const defaultBrowserSpeechProvider: SpeechProvider = {
  id: "browser-web-speech",
  displayName: "Browser Web Speech API",
  get supportsOnDeviceHint(): boolean {
    return supportsChromiumOnDeviceHint(getBrowserSpeechConstructor());
  },
  isAvailable(): boolean {
    return getBrowserSpeechConstructor() !== null;
  },
  getConstructor(): BrowserSpeechRecognitionConstructor | null {
    return getBrowserSpeechConstructor();
  },
  isOnDeviceSupported(): boolean {
    return supportsChromiumOnDeviceHint(getBrowserSpeechConstructor());
  },
};

/**
 * Placeholder extension point for future optional cloud providers (requires backend + consent).
 * Intentionally inactive in Local Demo Mode.
 */
export function createProviderExtensionNotice(id: Exclude<SpeechProviderId, "browser-web-speech">): string {
  return id === "bhashini"
    ? "Bhashini adapter hook ready (requires server endpoint + user consent)."
    : "Sarvam AI adapter hook ready (requires server endpoint + user consent).";
}
