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
    <section className="mx-auto flex min-h-[calc(100vh-64px)] w-full max-w-4xl flex-1 flex-col items-center justify-center px-4 py-10 text-center text-[#111827] md:px-10">
      <div className="flex h-24 w-24 items-center justify-center rounded-full border-2 border-[#15803D] bg-[#F0FDF4] text-[#15803D]">
        <Icon name="done" size={56} />
      </div>

      <p className="mt-6 break-words text-[24px] font-bold leading-snug text-[#4B5563] md:text-[28px]">
        {yourTokenLabel}
      </p>

      <div className="mt-4 rounded-[20px] border-4 border-[#0B3D91] bg-white px-10 py-6">
        <h1 className="break-words text-[64px] font-black leading-none tracking-tight text-[#0B3D91] sm:text-[88px] md:text-[120px]">
          {token}
        </h1>
      </div>

      <p className="mt-8 max-w-2xl break-words text-[26px] font-semibold leading-relaxed text-[#111827] md:text-[32px]">
        {message}
      </p>

      <button
        type="button"
        onClick={onRestart}
        className="kiosk-focus-on-primary mt-10 flex min-h-[76px] min-w-[260px] items-center justify-center gap-3 rounded-[20px] border-2 border-[#0B3D91] bg-[#0B3D91] px-8 py-4 text-[24px] font-bold leading-snug text-white hover:bg-[#082f70]"
      >
        <Icon name="repeat" size={28} className="shrink-0" />
        <span className="break-words">{startAgainLabel}</span>
      </button>
    </section>
  );
}
