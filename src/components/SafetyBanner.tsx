import { Icon } from "./Icon";

export interface SafetyBannerProps {
  text: string;
}

export function SafetyBanner({ text }: SafetyBannerProps) {
  return (
    <div
      role="region"
      aria-label="Safety warning"
      className="flex min-h-16 w-full items-center justify-center gap-3 bg-[#B91C1C] px-4 py-3 text-center text-[20px] font-bold leading-snug text-white md:px-8 md:text-[22px]"
    >
      <Icon name="warning" size={28} className="shrink-0" />
      <span className="break-words">{text}</span>
    </div>
  );
}
