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
    <div className="mx-auto grid w-full max-w-md grid-cols-3 gap-3 rounded-[20px] border-2 border-[#E5E7EB] bg-white p-4">
      {TOP_DIGITS.map((digit) => (
        <button
          key={digit}
          type="button"
          onClick={() => onDigit(digit)}
          className="kiosk-focus flex min-h-[72px] items-center justify-center rounded-[20px] border-2 border-[#0B3D91] bg-[#FFFBF5] text-[30px] font-bold text-[#111827] hover:bg-[#EFF6FF]"
        >
          {digit}
        </button>
      ))}

      <button
        type="button"
        onClick={onDelete}
        className="kiosk-focus flex min-h-[72px] flex-col items-center justify-center gap-1 rounded-[20px] border-2 border-[#B91C1C] bg-white px-2 py-2 text-[20px] font-bold text-[#B91C1C] hover:bg-[#FEF2F2]"
      >
        <Icon name="backspace" size={26} />
        <span className="break-words leading-tight">{deleteLabel}</span>
      </button>

      <button
        type="button"
        onClick={() => onDigit("0")}
        className="kiosk-focus flex min-h-[72px] items-center justify-center rounded-[20px] border-2 border-[#0B3D91] bg-[#FFFBF5] text-[30px] font-bold text-[#111827] hover:bg-[#EFF6FF]"
      >
        0
      </button>

      <button
        type="button"
        onClick={onDone}
        className="kiosk-focus-on-primary flex min-h-[72px] flex-col items-center justify-center gap-1 rounded-[20px] border-2 border-[#15803D] bg-[#15803D] px-2 py-2 text-[20px] font-bold text-white hover:bg-[#166534]"
      >
        <Icon name="check" size={26} />
        <span className="break-words leading-tight">{doneLabel}</span>
      </button>
    </div>
  );
}
