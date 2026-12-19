import type { Lang, MicState } from "../types";
import { Icon } from "./Icon";
import { MicButton } from "./MicButton";

export interface LanguageChoice {
  lang: Lang;
  label: string;
  sublabel?: string;
}

export interface LanguageScreenProps {
  micState: MicState;
  transcript: string;
  onMic: () => void;
  onSelect: (lang: Lang) => void;
  heading?: string;
  subheading?: string;
  languages?: LanguageChoice[];
  micStatusLabels?: Partial<Record<MicState, string>>;
}

const DEFAULT_LANGUAGES: LanguageChoice[] = [
  { lang: "hi", label: "हिन्दी", sublabel: "Hindi" },
  { lang: "te", label: "తెలుగు", sublabel: "Telugu" },
  { lang: "en", label: "English", sublabel: "Indian English" },
];

const SCRIPT_BADGE: Record<Lang, string> = {
  hi: "अ",
  te: "తె",
  en: "EN",
  ta: "த",
};

const DEFAULT_MIC_LABELS: Record<MicState, string> = {
  idle: "Or tap the microphone and say your language",
  starting: "Starting microphone…",
  speaking: "Please listen…",
  listening: "Listening… say your language",
  speechDetected: "Hearing you… keep speaking",
  processing: "Checking language…",
  error: "Could not hear clearly. Tap a button or try again.",
};

export function LanguageScreen({
  micState,
  transcript,
  onMic,
  onSelect,
  heading = "Choose your language",
  subheading = "अपनी भाषा चुनें  •  భాషను ఎంచుకోండి",
  languages = DEFAULT_LANGUAGES,
  micStatusLabels,
}: LanguageScreenProps) {
  const statusLabel = micStatusLabels?.[micState] ?? DEFAULT_MIC_LABELS[micState];

  return (
    <section className="kiosk-step-enter mx-auto flex w-full max-w-5xl flex-1 flex-col items-center px-4 py-8 text-[#111827] md:px-10 md:py-10">
      <div className="mb-4 flex h-18 w-18 items-center justify-center rounded-[20px] border-2 border-[#DCE4EE] bg-white text-[#0A3678] shadow-xs">
        <Icon name="language" size={40} />
      </div>

      <h1 className="max-w-3xl break-words text-center text-[34px] font-black leading-[1.24] text-[#0F172A] md:text-[48px]">
        {heading}
      </h1>

      {subheading && (
        <p className="mt-3 max-w-4xl break-words text-center text-[20px] font-semibold leading-relaxed text-[#475569] md:text-[23px]">
          {subheading}
        </p>
      )}

      <div className="mt-8 grid w-full grid-cols-1 gap-4 sm:grid-cols-3 md:gap-5">
        {languages.map((item) => (
          <button
            key={item.lang}
            type="button"
            lang={item.lang}
            onClick={() => onSelect(item.lang)}
            className="kiosk-focus kiosk-card-interactive flex min-h-[112px] items-center justify-between gap-3 px-5 py-4 text-left"
          >
            <div className="min-w-0">
              <span className="block whitespace-nowrap text-[26px] font-black leading-[1.25] text-[#0A3678] lg:text-[30px]">
                {item.label}
              </span>
              {item.sublabel && (
                <span className="mt-0.5 block text-[16px] font-semibold text-[#475569]">
                  {item.sublabel}
                </span>
              )}
            </div>
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] border border-[#DCE4EE] bg-[#EBF2FD] text-[20px] font-black text-[#0A3678]">
              {SCRIPT_BADGE[item.lang] ?? item.lang.toUpperCase()}
            </span>
          </button>
        ))}
      </div>

      <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-dashed border-[#CBD5E1] bg-white/80 px-4 py-1.5 text-[14px] font-bold text-[#64748B]">
        <span lang="ta">தமிழ் (Tamil)</span>
        <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-black text-[#92400E]">
          Coming Soon
        </span>
      </div>

      <div className="mt-10 flex w-full flex-col items-center">
        {transcript && (
          <div
            role="status"
            aria-live="polite"
            className={`mb-6 w-full max-w-xl rounded-[20px] border-2 bg-white px-6 py-4 text-center text-[21px] font-semibold text-[#111827] shadow-xs ${
              micState === "listening" ? "border-[#F59E0B]" : "border-[#0A3678]"
            }`}
          >
            <span className="break-words">{transcript}</span>
          </div>
        )}

        <MicButton micState={micState} statusLabel={statusLabel} onClick={onMic} />
      </div>
    </section>
  );
}
