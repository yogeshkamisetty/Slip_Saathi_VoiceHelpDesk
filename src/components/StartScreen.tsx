import { BrandLogo } from "./BrandLogo";
import { Icon } from "./Icon";

export interface StartScreenProps {
  title: string;
  buttonLabel: string;
  helperText?: string;
  bankLabel?: string;
  capabilitiesText?: string;
  onStart: () => void;
}

export function StartScreen({
  title,
  buttonLabel,
  helperText,
  bankLabel = "Grameen Sahakari Bank",
  capabilitiesText = "Deposit • Withdrawal + OTP • Fixed Deposit • Address / KYC",
  onStart,
}: StartScreenProps) {
  const capabilityChips = capabilitiesText
    .split("•")
    .map((item) => item.trim())
    .filter(Boolean);

  return (
    <section className="kiosk-step-enter mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-4 py-5 text-center md:px-10 md:py-8">
      <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#DCE4EE] bg-white px-4 py-1.5 text-[15px] font-bold text-[#0A3678] shadow-xs">
        <Icon name="purpose" size={18} className="text-[#D97706]" />
        <span>{bankLabel}</span>
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-center gap-2 text-[15px] font-bold text-[#475569]">
        <span className="rounded-full border border-[#DCE4EE] bg-white px-3.5 py-1">తెలుగు</span>
        <span className="rounded-full border border-[#DCE4EE] bg-white px-3.5 py-1">हिन्दी</span>
        <span className="rounded-full border border-[#DCE4EE] bg-white px-3.5 py-1">English</span>
      </div>

      <h1 className="mb-5 flex items-center justify-center gap-3 text-[32px] font-black tracking-tight text-[#0A3678] md:text-[42px]">
        <BrandLogo size={42} className="shrink-0" />
        <span>{title}</span>
      </h1>

      <button
        type="button"
        onClick={onStart}
        className="kiosk-focus-on-primary group flex min-h-[172px] w-full max-w-2xl flex-col items-center justify-center gap-4 rounded-[28px] border-4 border-[#0A3678] bg-gradient-to-b from-[#0F4C9C] to-[#0A3678] px-8 py-7 text-white shadow-[0_14px_34px_rgb(10_54_120/22%)] transition-all hover:-translate-y-0.5 hover:shadow-[0_18px_40px_rgb(10_54_120/28%)] active:translate-y-0 md:min-h-[195px]"
      >
        <span className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-[#F59E0B]/70 bg-[#08295C] shadow-inner transition-transform group-hover:scale-105">
          <Icon name="mic" size={44} className="text-[#FDE68A]" />
        </span>
        <span className="break-words text-[32px] font-black leading-[1.2] md:text-[44px]">
          {buttonLabel}
        </span>
      </button>

      {helperText && (
        <p className="mt-5 max-w-2xl break-words text-[18px] font-medium leading-relaxed text-[#475569] md:text-[21px]">
          {helperText}
        </p>
      )}

      {capabilityChips.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {capabilityChips.map((chip) => (
            <span
              key={chip}
              className="rounded-[12px] border border-[#DCE4EE] bg-white/90 px-3.5 py-1.5 text-[14px] font-bold text-[#334155] shadow-2xs"
            >
              {chip}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
