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
    ? "border-[#B91C1C] bg-[#B91C1C] text-white"
    : isSpeechDetected
      ? "mic-listening border-[#F59E0B] bg-[#15803D] text-white"
      : isListening
        ? "mic-listening border-[#F59E0B] bg-[#0B3D91] text-white"
        : isSpeaking || isStarting
          ? "border-[#0B3D91] bg-white text-[#0B3D91]"
          : "border-[#0B3D91] bg-[#0B3D91] text-white";

  const statusTextColor = isError
    ? "text-[#B91C1C]"
    : isSpeechDetected
      ? "text-[#15803D]"
      : isSpeaking || isListening
        ? "text-[#111827]"
        : "text-[#4B5563]";

  return (
    <div className="flex flex-col items-center">
      <button
        type="button"
        onClick={onClick}
        aria-label={statusLabel}
        aria-pressed={isListening}
        className={`kiosk-focus-on-primary relative flex h-[160px] w-[160px] shrink-0 items-center justify-center rounded-full border-[6px] transition-colors ${stateClasses}`}
      >
        {isProcessing || isStarting ? (
          <span
            className={`mic-spinner ${isStarting ? "border-t-[#0B3D91]!" : ""}`}
            aria-hidden="true"
          />
        ) : isSpeaking ? (
          <Icon name="speaker" size={68} />
        ) : isError ? (
          <Icon name="warning" size={68} />
        ) : (
          <Icon name="mic" size={68} />
        )}
      </button>

      <p
        aria-live="polite"
        className={`mt-5 flex max-w-xl flex-wrap items-center justify-center gap-2.5 text-center text-[22px] font-bold leading-snug ${statusTextColor}`}
      >
        {isListening && <Icon name="mic" size={26} />}
        {isStarting && <Icon name="clock" size={26} />}
        {isSpeaking && <Icon name="speaker" size={26} />}
        {isProcessing && <Icon name="clock" size={26} />}
        {isError && <Icon name="warning" size={26} />}
        <span>{statusLabel}</span>
      </p>
    </div>
  );
}
