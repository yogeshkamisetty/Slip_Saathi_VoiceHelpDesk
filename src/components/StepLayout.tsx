import type { ReactNode } from "react";
import type { MicState, StepIconName, TFn } from "../types";
import { translateLabel } from "../utils/format";
import { BrandLogo } from "./BrandLogo";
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
  branchLabel?: string;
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
  branchLabel,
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

  const progressPct = Math.min(100, Math.max(8, Math.round((step / Math.max(1, totalSteps)) * 100)));

  return (
    <div className="flex flex-1 flex-col text-[#111827]">
      <header className="sticky top-0 z-20 border-b border-[#DCE4EE] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1140px] flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-8">
          <div className="flex flex-wrap items-center gap-3">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="kiosk-focus flex min-h-14 min-w-14 items-center gap-2 rounded-[16px] border-2 border-[#0A3678] bg-white px-4 py-2 text-[19px] font-bold text-[#0A3678] transition-colors hover:bg-[#EBF2FD]"
              >
                <Icon name="back" size={24} />
                <span>{backLabel}</span>
              </button>
            )}
            <div className="px-1">
              <div className="flex flex-wrap items-center gap-2">
                <BrandLogo size={24} className="shrink-0" />
                <p className="text-[19px] font-black leading-snug text-[#0A3678]">{appName}</p>
                <span className="rounded-full bg-[#EBF2FD] px-3 py-0.5 text-[15px] font-bold text-[#0A3678]">
                  {stepLabel}
                </span>
              </div>
              {branchLabel && (
                <p className="mt-0.5 text-[14px] font-semibold text-[#475569]">{branchLabel}</p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label={settingsLabel}
            className="kiosk-focus flex min-h-14 min-w-14 items-center gap-2 rounded-[16px] border-2 border-[#DCE4EE] bg-white px-4 py-2 text-[18px] font-bold text-[#0A3678] transition-colors hover:border-[#0A3678] hover:bg-[#EBF2FD]"
          >
            <Icon name="settings" size={24} />
            <span className="hidden sm:inline">{settingsLabel}</span>
          </button>
        </div>

        <div className="h-1.5 w-full bg-[#E2E8F0]" aria-hidden="true">
          <div
            className="h-full bg-gradient-to-r from-[#0A3678] to-[#D97706] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </header>

      <div className="kiosk-step-enter mx-auto flex w-full max-w-[1060px] flex-1 flex-col items-center px-4 py-7 md:px-10 md:py-9">
        <div className="mb-4 flex h-18 w-18 items-center justify-center rounded-[20px] border-2 border-[#DCE4EE] bg-white text-[#0A3678] shadow-xs">
          <Icon name={icon} size={40} />
        </div>

        <h1
          className={`max-w-4xl break-words text-center font-black leading-[1.24] text-[#0F172A] ${
            enlargeQuestion ? "text-[38px] md:text-[52px]" : "text-[32px] md:text-[46px]"
          }`}
        >
          {question}
        </h1>

        {children && <div className="mt-7 w-full">{children}</div>}

        <div className="mt-auto flex w-full flex-col items-center pt-9">
          {errorText && (
            <div
              role="alert"
              className="mb-5 flex w-full max-w-2xl items-center justify-center gap-3 rounded-[18px] border-2 border-[#B91C1C] bg-[#FEF2F2] px-6 py-4 text-center text-[20px] font-bold leading-snug text-[#B91C1C] shadow-xs"
            >
              <Icon name="warning" size={28} className="shrink-0" />
              <span className="break-words">{errorText}</span>
            </div>
          )}

          {!errorText && transcript && (
            <div
              role="status"
              aria-live="polite"
              className={`mb-5 w-full max-w-2xl rounded-[18px] border-2 bg-white px-6 py-3.5 text-center text-[20px] font-semibold leading-snug text-[#111827] shadow-xs ${
                micState === "listening" ? "border-[#F59E0B]" : "border-[#0A3678]"
              }`}
            >
              <span className="break-words">{transcript}</span>
            </div>
          )}

          <MicButton micState={micState} statusLabel={micStatusLabel} onClick={onMic} />

          <div className="mt-7 flex w-full flex-wrap items-center justify-center gap-3.5">
            <button
              type="button"
              onClick={onRepeat}
              className="kiosk-focus flex min-h-14 items-center justify-center gap-2.5 rounded-[18px] border-2 border-[#0A3678] bg-white px-5 py-3 text-[19px] font-bold text-[#0A3678] transition-colors hover:bg-[#EBF2FD]"
            >
              <Icon name="repeat" size={24} className="shrink-0" />
              <span className="break-words">{repeatLabel}</span>
            </button>

            <button
              type="button"
              onClick={onCallStaff}
              className="kiosk-focus flex min-h-14 items-center justify-center gap-2.5 rounded-[18px] border-2 border-[#0A3678] bg-white px-5 py-3 text-[19px] font-bold text-[#0A3678] transition-colors hover:bg-[#EBF2FD]"
            >
              <Icon name="staff" size={24} className="shrink-0" />
              <span className="break-words">{callStaffLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
