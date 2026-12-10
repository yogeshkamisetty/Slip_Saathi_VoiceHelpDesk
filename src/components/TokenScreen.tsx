import type { TFn } from "../types";
import { translateLabel } from "../utils/format";
import { Icon } from "./Icon";

export interface TokenScreenProps {
  t: TFn;
  token: string;
  message: string;
  onRestart: () => void;
}

export function TokenScreen({ t, token, message, onRestart }: TokenScreenProps) {
  const yourTokenLabel = translateLabel(t, "yourToken", "Your token number");
  const startAgainLabel = translateLabel(t, "startAgain", "Start again");

  return (
    <section className="kiosk-step-enter mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-4 py-10 text-center text-[#111827] md:px-10">
      <div className="flex h-22 w-22 items-center justify-center rounded-full border-2 border-[#15803D] bg-[#F0FDF4] text-[#15803D] shadow-sm">
        <Icon name="done" size={50} />
      </div>

      <div className="kiosk-card mt-6 w-full max-w-xl overflow-hidden">
        <div className="border-b-2 border-dashed border-[#CBD5E1] bg-[#EBF2FD] px-6 py-4">
          <p className="break-words text-[22px] font-bold leading-snug text-[#0A3678] md:text-[26px]">
            {yourTokenLabel}
          </p>
        </div>

        <div className="px-8 py-8">
          <h1 className="break-words text-[68px] font-black leading-none tracking-tight tabular-nums text-[#0A3678] sm:text-[92px] md:text-[116px]">
            {token}
          </h1>
        </div>
      </div>

      <p className="mt-7 max-w-2xl break-words text-[23px] font-semibold leading-relaxed text-[#0F172A] md:text-[28px]">
        {message}
      </p>

      <button
        type="button"
        onClick={onRestart}
        className="kiosk-focus-on-primary mt-9 flex min-h-[74px] min-w-[260px] items-center justify-center gap-3 rounded-[20px] border-2 border-[#0A3678] bg-gradient-to-b from-[#0F4C9C] to-[#0A3678] px-8 py-4 text-[23px] font-bold leading-snug text-white shadow-[0_8px_20px_rgb(10_54_120/20%)] transition-all hover:-translate-y-0.5 active:translate-y-0"
      >
        <Icon name="repeat" size={26} className="shrink-0" />
        <span className="break-words">{startAgainLabel}</span>
      </button>
    </section>
  );
}
