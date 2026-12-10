import type { MicState } from "../types";
import { Icon } from "./Icon";

export interface MicButtonProps {
  micState: MicState;
  statusLabel: string;
  onClick: () => void;
}

export function MicButton({ micState, statusLabel, onClick }: MicButtonProps) {
  const isStarting = micState === "starting";
  const isListening = micState === "listening" || micState === "speechDetected";
  const isSpeechDetected = micState === "speechDetected";
  const isSpeaking = micState === "speaking";
  const isProcessing = micState === "processing";
  const isError = micState === "error";

  const stateClasses = isError
    ? "border-[#B91C1C] bg-[#B91C1C] text-white shadow-[0_12px_28px_rgb(185_28_28/26%)]"
    : isSpeechDetected
      ? "mic-listening border-[#F59E0B] bg-[#15803D] text-white shadow-[0_12px_28px_rgb(21_128_61/26%)]"
      : isListening
        ? "mic-listening border-[#F59E0B] bg-[#0A3678] text-white shadow-[0_12px_28px_rgb(10_54_120/26%)]"
        : isSpeaking || isStarting
          ? "border-[#0A3678] bg-white text-[#0A3678] shadow-md"
          : "border-[#0A3678] bg-gradient-to-b from-[#0F4C9C] to-[#0A3678] text-white shadow-[0_12px_28px_rgb(10_54_120/24%)] hover:-translate-y-0.5";

  const statusTextColor = isError
    ? "text-[#B91C1C]"
    : isSpeechDetected
      ? "text-[#15803D]"
      : isSpeaking || isListening
        ? "text-[#0F172A]"
        : "text-[#475569]";

  return (
    <div className="flex flex-col items-center">
      <button
        type="button"
        onClick={onClick}
        aria-label={statusLabel}
        aria-pressed={isListening}
        className={`kiosk-focus-on-primary relative flex h-[152px] w-[152px] shrink-0 items-center justify-center rounded-full border-[6px] transition-all active:translate-y-0 ${stateClasses}`}
      >
        {isProcessing || isStarting ? (
          <span
            className={`mic-spinner ${isStarting ? "border-t-[#0A3678]!" : ""}`}
            aria-hidden="true"
          />
        ) : isSpeaking ? (
          <Icon name="speaker" size={64} />
        ) : isError ? (
          <Icon name="warning" size={64} />
        ) : (
          <Icon name="mic" size={64} />
        )}
      </button>

      <p
        aria-live="polite"
        className={`mt-4 flex max-w-xl flex-wrap items-center justify-center gap-2 text-center text-[20px] font-bold leading-snug ${statusTextColor}`}
      >
        {isListening && <Icon name="mic" size={24} />}
        {isStarting && <Icon name="clock" size={24} />}
        {isSpeaking && <Icon name="speaker" size={24} />}
        {isProcessing && <Icon name="clock" size={24} />}
        {isError && <Icon name="warning" size={24} />}
        <span>{statusLabel}</span>
      </p>
    </div>
  );
}
