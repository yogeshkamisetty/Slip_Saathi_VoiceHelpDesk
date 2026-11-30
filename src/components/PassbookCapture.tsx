import { useRef } from "react";
import type { TFn } from "../types";
import { translateLabel } from "../utils/format";
import { Icon } from "./Icon";

export interface PassbookCaptureProps {
  t: TFn;
  busy: boolean;
  errorText?: string;
  onCapture: (blob: Blob) => void;
  onUseSample: () => void;
  onCancel: () => void;
}

export function PassbookCapture({
  t,
  busy,
  errorText,
  onCapture,
  onUseSample,
  onCancel,
}: PassbookCaptureProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const readingLabel = translateLabel(t, "readingPassbook", "Reading passbook… please hold steady");
  const guideLabel = translateLabel(
    t,
    "placePassbook",
    "Place the open passbook page inside this frame",
  );
  const takePhotoLabel = translateLabel(t, "takePhoto", "Take photo");
  const useSampleLabel = translateLabel(t, "useSample", "Use sample passbook");
  const cancelLabel = translateLabel(t, "cancel", "Cancel");

  const hasError = Boolean(errorText) && !busy;

  return (
    <div className="mx-auto w-full max-w-3xl">
      <div
        className={`relative flex min-h-[260px] w-full items-center justify-center rounded-[20px] border-4 p-6 md:min-h-[320px] md:p-8 ${
          hasError
            ? "border-[#B91C1C] bg-[#FEF2F2] text-[#B91C1C]"
            : "border-[#0B3D91] bg-[#111827] text-white"
        }`}
      >
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-5 rounded-[16px] border-4 border-dashed md:inset-7 ${
            hasError ? "border-[#B91C1C]" : "border-white"
          }`}
        />

        <div className="relative z-10 flex max-w-xl flex-col items-center px-6 py-6 text-center">
          {busy ? (
            <>
              <span className="mic-spinner" aria-hidden="true" />
              <p
                role="status"
                aria-live="polite"
                className="mt-5 break-words text-[24px] font-bold leading-snug text-white"
              >
                {readingLabel}
              </p>
            </>
          ) : hasError ? (
            <>
              <Icon name="warning" size={56} />
              <p
                role="alert"
                className="mt-4 break-words text-[24px] font-bold leading-snug text-[#B91C1C]"
              >
                {errorText}
              </p>
            </>
          ) : (
            <>
              <Icon name="camera" size={60} />
              <p className="mt-4 break-words text-[24px] font-bold leading-snug text-white">
                {guideLabel}
              </p>
            </>
          )}
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            onCapture(file);
            event.target.value = "";
          }
        }}
      />

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => fileInputRef.current?.click()}
          className="kiosk-focus-on-primary flex min-h-16 items-center justify-center gap-3 rounded-[20px] border-2 border-[#0B3D91] bg-[#0B3D91] px-5 py-4 text-[20px] font-bold leading-snug text-white hover:bg-[#082f70]"
        >
          <Icon name="camera" size={28} className="shrink-0" />
          <span className="break-words">{takePhotoLabel}</span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={onUseSample}
          className="kiosk-focus flex min-h-16 items-center justify-center gap-3 rounded-[20px] border-2 border-[#0B3D91] bg-white px-5 py-4 text-[20px] font-bold leading-snug text-[#0B3D91] hover:bg-[#EFF6FF]"
        >
          <Icon name="passbook" size={28} className="shrink-0" />
          <span className="break-words">{useSampleLabel}</span>
        </button>

        <button
          type="button"
          onClick={onCancel}
          className="kiosk-focus flex min-h-16 items-center justify-center gap-3 rounded-[20px] border-2 border-[#B91C1C] bg-white px-5 py-4 text-[20px] font-bold leading-snug text-[#B91C1C] hover:bg-[#FEF2F2]"
        >
          <Icon name="close" size={28} className="shrink-0" />
          <span className="break-words">{cancelLabel}</span>
        </button>
      </div>
    </div>
  );
}
