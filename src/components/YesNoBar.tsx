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
        className="kiosk-focus-on-primary flex min-h-[84px] items-center justify-center gap-3 rounded-[20px] border-2 border-[#15803D] bg-[#15803D] px-6 py-4 text-[24px] font-bold leading-snug text-white hover:bg-[#166534]"
      >
        <Icon name="check" size={32} className="shrink-0" />
        <span className="break-words">{yesLabel}</span>
      </button>

      <button
        type="button"
        onClick={onNo}
        className="kiosk-focus flex min-h-[84px] items-center justify-center gap-3 rounded-[20px] border-2 border-[#B91C1C] bg-white px-6 py-4 text-[24px] font-bold leading-snug text-[#B91C1C] hover:bg-[#FEF2F2]"
      >
        <Icon name="close" size={32} className="shrink-0" />
        <span className="break-words">{noLabel}</span>
      </button>
    </div>
  );
}
