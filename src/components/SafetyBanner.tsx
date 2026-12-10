import { Icon } from "./Icon";

export interface SafetyBannerProps {
  text: string;
  alert?: boolean;
}

export function SafetyBanner({ text, alert = false }: SafetyBannerProps) {
  return (
    <div
      role={alert ? "alert" : "region"}
      aria-label="Safety warning"
      className={`flex min-h-12 w-full items-center justify-center gap-2.5 px-4 py-2 text-center text-[17px] font-bold leading-snug transition-colors md:px-8 md:text-[19px] ${
        alert
          ? "bg-[#B91C1C] text-white shadow-sm"
          : "border-b border-[#1E293B] bg-[#0F172A] text-[#F8FAFC]"
      }`}
    >
      <Icon
        name={alert ? "warning" : "shield"}
        size={22}
        className={`shrink-0 ${alert ? "text-white" : "text-[#F59E0B]"}`}
      />
      <span className="break-words">{text}</span>
    </div>
  );
}
