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
  { lang: "ta", label: "தமிழ்", sublabel: "Tamil" },
  { lang: "en", label: "English" },
];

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
  subheading = "अपनी भाषा चुनें  •  భాషను ఎంచుకోండి  •  மொழியைத் தேர்ந்தெடுக்கவும்",
  languages = DEFAULT_LANGUAGES,
  micStatusLabels,
}: LanguageScreenProps) {
  const statusLabel = micStatusLabels?.[micState] ?? DEFAULT_MIC_LABELS[micState];

  return (
    <section className="mx-auto flex min-h-[calc(100vh-64px)] w-full max-w-5xl flex-1 flex-col items-center px-4 py-8 text-[#111827] md:px-10 md:py-10">
      <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-[20px] border-2 border-[#0B3D91] bg-white text-[#0B3D91]">
        <Icon name="language" size={46} />
      </div>

      <h1 className="max-w-3xl break-words text-center text-[36px] font-bold leading-[1.28] md:text-[52px]">
        {heading}
      </h1>

      {subheading && (
        <p className="mt-3 max-w-4xl break-words text-center text-[22px] font-semibold leading-relaxed text-[#4B5563] md:text-[24px]">
          {subheading}
        </p>
      )}

      <div className="mt-8 grid w-full grid-cols-1 gap-4 sm:grid-cols-2">
        {languages.map((item) => (
          <button
            key={item.lang}
            type="button"
            lang={item.lang}
            onClick={() => onSelect(item.lang)}
            className="kiosk-focus flex min-h-[104px] flex-wrap items-center justify-between gap-3 rounded-[20px] border-2 border-[#0B3D91] bg-white px-7 py-6 text-left transition-colors hover:bg-[#EFF6FF]"
          >
            <span className="break-words text-[32px] font-bold leading-[1.3] text-[#0B3D91] md:text-[38px]">
              {item.label}
            </span>
            {item.sublabel && (
              <span className="text-[20px] font-semibold text-[#4B5563]">{item.sublabel}</span>
            )}
          </button>
        ))}
      </div>

      <div className="mt-10 flex w-full flex-col items-center">
        {transcript && (
          <div
            role="status"
            aria-live="polite"
            className={`mb-6 w-full max-w-xl rounded-[20px] border-2 bg-white px-6 py-4 text-center text-[22px] font-semibold text-[#111827] ${
              micState === "listening" ? "border-[#F59E0B]" : "border-[#0B3D91]"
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
