import { Icon } from "./Icon";

export type ChoiceIconType = "deposit" | "withdraw" | "fd" | "address" | "other";

export interface ChoiceOption<T extends string = string> {
  id: T;
  label: string;
  icon: ChoiceIconType;
  badge?: string;
}

export interface ChoiceButtonsProps<T extends string = string> {
  options: ChoiceOption<T>[];
  onChoose: (id: T) => void;
}

export function ChoiceButtons<T extends string = string>({
  options,
  onChoose,
}: ChoiceButtonsProps<T>) {
  const gridCols = options.length <= 3 ? "md:grid-cols-3" : "md:grid-cols-2 lg:grid-cols-3";
  return (
    <div className={`mx-auto grid w-full max-w-5xl grid-cols-1 gap-4 ${gridCols} md:gap-5`}>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          onClick={() => onChoose(option.id)}
          className="kiosk-focus kiosk-card-interactive relative flex min-h-[112px] items-center gap-4 p-5 text-left md:min-h-[184px] md:flex-col md:justify-center md:p-6 md:text-center"
        >
          {option.badge && (
            <span className="absolute top-3 right-3 rounded-full border border-[#F59E0B] bg-[#FEF3C7] px-2.5 py-0.5 text-[13px] font-black text-[#92400E]">
              {option.badge}
            </span>
          )}
          <span className="flex h-15 w-15 shrink-0 items-center justify-center rounded-[16px] bg-[#0A3678] text-white shadow-xs md:h-18 md:w-18">
            <Icon name={option.icon} size={38} />
          </span>
          <span className="break-words text-[22px] font-bold leading-[1.3] text-[#0F172A] md:text-[24px]">
            {option.label}
          </span>
        </button>
      ))}
    </div>
  );
}
