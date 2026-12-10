import { Icon } from "./Icon";

export interface YesNoBarProps {
  yesLabel: string;
  noLabel: string;
  onYes: () => void;
  onNo: () => void;
}

export function YesNoBar({ yesLabel, noLabel, onYes, onNo }: YesNoBarProps) {
  return (
    <div className="mx-auto grid w-full max-w-2xl grid-cols-1 gap-4 sm:grid-cols-2">
      <button
        type="button"
        onClick={onYes}
        className="kiosk-focus-on-primary flex min-h-[82px] items-center justify-center gap-3 rounded-[20px] border-2 border-[#15803D] bg-[#15803D] px-6 py-4 text-[23px] font-bold leading-snug text-white shadow-[0_8px_20px_rgb(21_128_61/20%)] transition-all hover:-translate-y-0.5 hover:bg-[#166534] active:translate-y-0"
      >
        <Icon name="check" size={30} className="shrink-0" />
        <span className="break-words">{yesLabel}</span>
      </button>

      <button
        type="button"
        onClick={onNo}
        className="kiosk-focus flex min-h-[82px] items-center justify-center gap-3 rounded-[20px] border-2 border-[#B91C1C] bg-white px-6 py-4 text-[23px] font-bold leading-snug text-[#B91C1C] shadow-xs transition-all hover:-translate-y-0.5 hover:bg-[#FEF2F2] active:translate-y-0"
      >
        <Icon name="close" size={30} className="shrink-0" />
        <span className="break-words">{noLabel}</span>
      </button>
    </div>
  );
}
