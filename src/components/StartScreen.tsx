import { Icon } from "./Icon";

export interface StartScreenProps {
  title: string;
  buttonLabel: string;
  helperText?: string;
  onStart: () => void;
}

export function StartScreen({ title, buttonLabel, helperText, onStart }: StartScreenProps) {
  return (
    <section className="mx-auto flex min-h-[calc(100vh-64px)] w-full max-w-4xl flex-1 flex-col items-center justify-center px-4 py-10 text-center md:px-10">
      <p className="mb-8 text-[28px] font-bold leading-snug text-[#0B3D91] md:text-[34px]">
        {title}
      </p>

      <button
        type="button"
        onClick={onStart}
        className="kiosk-focus-on-primary flex min-h-[208px] w-full max-w-2xl flex-col items-center justify-center gap-6 rounded-[20px] border-4 border-[#0B3D91] bg-[#0B3D91] px-8 py-10 text-white transition-colors hover:bg-[#082f70] active:translate-y-px"
      >
        <span className="flex h-24 w-24 items-center justify-center rounded-full border-2 border-white bg-[#082f70]">
          <Icon name="phone" size={56} />
        </span>
        <span className="break-words text-[36px] font-bold leading-[1.25] md:text-[52px]">
          {buttonLabel}
        </span>
      </button>

      {helperText && (
        <p className="mt-8 max-w-2xl break-words text-[22px] leading-relaxed text-[#4B5563] md:text-[24px]">
          {helperText}
        </p>
      )}
    </section>
  );
}
