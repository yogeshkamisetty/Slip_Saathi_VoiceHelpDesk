import type { ReactNode } from "react";
import type { MicState, StepIconName, TFn } from "../types";
import { translateLabel } from "../utils/format";
import { Icon } from "./Icon";
import { MicButton } from "./MicButton";

export interface StepLayoutProps {
  t: TFn;
  step: number;
  totalSteps: number;
  icon: StepIconName;
  question: string;
  micState: MicState;
  transcript: string;
  errorText?: string;
  onMic: () => void;
  onRepeat: () => void;
  onCallStaff: () => void;
  onBack?: () => void;
  onOpenSettings: () => void;
  enlargeQuestion?: boolean;
  children?: ReactNode;
}

const MIC_FALLBACKS: Record<MicState, string> = {
  idle: "Tap the microphone to speak",
  starting: "Starting microphone…",
  speaking: "Please listen…",
  listening: "Listening… speak now",
  speechDetected: "Hearing you… keep speaking",
  processing: "Please wait… checking",
  error: "Could not hear clearly. Try again.",
};

export function StepLayout({
  t,
  step,
  totalSteps,
  icon,
  question,
  micState,
  transcript,
  errorText,
  onMic,
  onRepeat,
  onCallStaff,
  onBack,
  onOpenSettings,
  enlargeQuestion = false,
  children,
}: StepLayoutProps) {
  const appName = translateLabel(t, "appName", "Slip Saathi");
  const stepLabel = translateLabel(t, "step", "Step {step} of {total}", {
    step,
    total: totalSteps,
  });
  const backLabel = translateLabel(t, "back", "Back");
  const settingsLabel = translateLabel(t, "settings", "Settings");
  const repeatLabel = translateLabel(t, "repeat", "Repeat question");
  const callStaffLabel = translateLabel(t, "callStaff", "Call staff");
  const micStatusLabel = translateLabel(t, `mic.${micState}`, MIC_FALLBACKS[micState]);

  return (
    <div className="flex min-h-[calc(100vh-64px)] flex-1 flex-col bg-[#FFFBF5] text-[#111827]">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#E5E7EB] bg-white px-4 py-3 md:px-8">
        <div className="flex flex-wrap items-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="kiosk-focus flex min-h-16 min-w-16 items-center gap-2 rounded-[20px] border-2 border-[#0B3D91] bg-white px-4 py-2 text-[20px] font-bold text-[#0B3D91] hover:bg-[#EFF6FF]"
            >
              <Icon name="back" size={28} />
              <span>{backLabel}</span>
            </button>
          )}
          <div className="px-1">
            <p className="text-[20px] font-bold leading-snug text-[#0B3D91]">{appName}</p>
            <p className="text-[20px] font-semibold leading-snug text-[#4B5563]">{stepLabel}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label={settingsLabel}
          className="kiosk-focus flex min-h-16 min-w-16 items-center gap-2 rounded-[20px] border-2 border-[#E5E7EB] bg-white px-4 py-2 text-[20px] font-bold text-[#0B3D91] hover:border-[#0B3D91]"
        >
          <Icon name="settings" size={28} />
          <span className="hidden sm:inline">{settingsLabel}</span>
        </button>
      </header>

      <div className="mx-auto flex w-full max-w-[1040px] flex-1 flex-col items-center px-4 py-8 md:px-10 md:py-10">
        <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-[20px] border-2 border-[#0B3D91] bg-white text-[#0B3D91]">
          <Icon name={icon} size={46} />
        </div>

        <h1
          className={`max-w-4xl break-words text-center font-bold leading-[1.28] text-[#111827] ${
            enlargeQuestion ? "text-[42px] md:text-[56px]" : "text-[36px] md:text-[52px]"
          }`}
        >
          {question}
        </h1>

        {children && <div className="mt-8 w-full">{children}</div>}

        <div className="mt-auto flex w-full flex-col items-center pt-10">
          {errorText && (
            <div
              role="alert"
              className="mb-6 flex w-full max-w-2xl items-center justify-center gap-3 rounded-[20px] border-2 border-[#B91C1C] bg-[#FEF2F2] px-6 py-4 text-center text-[22px] font-bold leading-snug text-[#B91C1C]"
            >
              <Icon name="warning" size={30} className="shrink-0" />
              <span className="break-words">{errorText}</span>
            </div>
          )}

          {!errorText && transcript && (
            <div
              role="status"
              aria-live="polite"
              className={`mb-6 w-full max-w-2xl rounded-[20px] border-2 bg-white px-6 py-4 text-center text-[22px] font-semibold leading-snug text-[#111827] ${
                micState === "listening" ? "border-[#F59E0B]" : "border-[#0B3D91]"
              }`}
            >
              <span className="break-words">{transcript}</span>
            </div>
          )}

          <MicButton micState={micState} statusLabel={micStatusLabel} onClick={onMic} />

          <div className="mt-8 flex w-full flex-wrap items-center justify-center gap-4">
            <button
              type="button"
              onClick={onRepeat}
              className="kiosk-focus flex min-h-16 items-center justify-center gap-3 rounded-[20px] border-2 border-[#0B3D91] bg-white px-6 py-4 text-[20px] font-bold text-[#0B3D91] hover:bg-[#EFF6FF]"
            >
              <Icon name="repeat" size={28} className="shrink-0" />
              <span className="break-words">{repeatLabel}</span>
            </button>

            <button
              type="button"
              onClick={onCallStaff}
              className="kiosk-focus flex min-h-16 items-center justify-center gap-3 rounded-[20px] border-2 border-[#0B3D91] bg-white px-6 py-4 text-[20px] font-bold text-[#0B3D91] hover:bg-[#EFF6FF]"
            >
              <Icon name="staff" size={28} className="shrink-0" />
              <span className="break-words">{callStaffLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
