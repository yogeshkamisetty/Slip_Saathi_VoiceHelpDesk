import { Icon } from "./Icon";

export interface KeypadProps {
  onDigit: (d: string) => void;
  onDelete: () => void;
  onDone: () => void;
  deleteLabel?: string;
  doneLabel?: string;
}

const TOP_DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

export function Keypad({
  onDigit,
  onDelete,
  onDone,
  deleteLabel = "Clear",
  doneLabel = "Done",
}: KeypadProps) {
  return (
    <div className="kiosk-card mx-auto grid w-full max-w-md grid-cols-3 gap-3 p-4">
      {TOP_DIGITS.map((digit) => (
        <button
          key={digit}
          type="button"
          onClick={() => onDigit(digit)}
          className="kiosk-focus flex min-h-[70px] items-center justify-center rounded-[18px] border-2 border-[#0A3678] bg-[#FFFDF9] text-[30px] font-black tabular-nums text-[#0F172A] shadow-2xs transition-colors hover:bg-[#EBF2FD] active:translate-y-px"
        >
          {digit}
        </button>
      ))}

      <button
        type="button"
        onClick={onDelete}
        className="kiosk-focus flex min-h-[70px] flex-col items-center justify-center gap-1 rounded-[18px] border-2 border-[#B91C1C] bg-white px-2 py-2 text-[18px] font-bold text-[#B91C1C] transition-colors hover:bg-[#FEF2F2] active:translate-y-px"
      >
        <Icon name="backspace" size={24} />
        <span className="break-words leading-tight">{deleteLabel}</span>
      </button>

      <button
        type="button"
        onClick={() => onDigit("0")}
        className="kiosk-focus flex min-h-[70px] items-center justify-center rounded-[18px] border-2 border-[#0A3678] bg-[#FFFDF9] text-[30px] font-black tabular-nums text-[#0F172A] shadow-2xs transition-colors hover:bg-[#EBF2FD] active:translate-y-px"
      >
        0
      </button>

      <button
        type="button"
        onClick={onDone}
        className="kiosk-focus-on-primary flex min-h-[70px] flex-col items-center justify-center gap-1 rounded-[18px] border-2 border-[#15803D] bg-[#15803D] px-2 py-2 text-[18px] font-bold text-white shadow-xs transition-colors hover:bg-[#166534] active:translate-y-px"
      >
        <Icon name="check" size={24} />
        <span className="break-words leading-tight">{doneLabel}</span>
      </button>
    </div>
  );
}
