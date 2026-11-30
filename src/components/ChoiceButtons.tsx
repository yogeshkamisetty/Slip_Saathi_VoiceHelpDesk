import { Icon } from "./Icon";

export type ChoiceIconType = "deposit" | "withdraw" | "fd" | "address" | "other";

export interface ChoiceOption<T extends string = string> {
  id: T;
  label: string;
  icon: ChoiceIconType;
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
    <div className={`mx-auto grid w-full max-w-5xl grid-cols-1 gap-4 ${gridCols} md:gap-6`}>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          onClick={() => onChoose(option.id)}
          className="kiosk-focus flex min-h-[120px] items-center gap-5 rounded-[20px] border-2 border-[#0B3D91] bg-white p-6 text-left transition-colors hover:bg-[#EFF6FF] md:min-h-[196px] md:flex-col md:justify-center md:text-center"
        >
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[16px] bg-[#0B3D91] text-white md:h-20 md:w-20">
            <Icon name={option.icon} size={42} />
          </span>
          <span className="break-words text-[24px] font-bold leading-[1.32] text-[#111827] md:text-[26px]">
            {option.label}
          </span>
        </button>
      ))}
    </div>
  );
}
