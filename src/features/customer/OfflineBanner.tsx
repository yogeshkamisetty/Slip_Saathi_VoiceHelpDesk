import { Icon } from "../../components/Icon";

export interface OfflineBannerProps {
  isOnline: boolean;
  isLocalDemo: boolean;
  hasDraft: boolean;
  onResumeDraft?: () => void;
  onDiscardDraft?: () => void;
}

export function OfflineBanner({
  isOnline,
  isLocalDemo,
  hasDraft,
  onResumeDraft,
  onDiscardDraft,
}: OfflineBannerProps) {
  return (
    <div className="print:hidden">
      <div className="flex flex-wrap items-center justify-center gap-2 border-b border-[#DCE4EE] bg-[#FFFDF9] px-3 py-1.5 text-center text-[13px] font-bold text-[#334155]">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#0A3678]/30 bg-[#EBF2FD] px-2.5 py-0.5 text-[#0A3678]">
          {isLocalDemo ? "Local Demo Mode (On-Device)" : "Remote Server Mode"}
        </span>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-black ${
            isOnline ? "bg-[#DCFCE7] text-[#15803D]" : "bg-[#FEE2E2] text-[#B91C1C]"
          }`}
        >
          {isOnline ? "Online" : "Offline — Audio & Forms Ready"}
        </span>
        <span className="hidden text-[12px] font-medium text-[#64748B] sm:inline">
          Fictional demo accounts only • No real bank CBS or live SMS
        </span>
      </div>

      {hasDraft && onResumeDraft && onDiscardDraft && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-center gap-3 border-b border-[#BFDBFE] bg-[#EFF6FF] px-4 py-2 text-[14px] font-bold text-[#0A3678]"
        >
          <Icon name="clock" size={18} />
          <span>Saved unfinished slip draft found on this device.</span>
          <button
            type="button"
            onClick={onResumeDraft}
            className="kiosk-focus-on-primary rounded-[10px] bg-[#0A3678] px-3 py-1 text-[13px] font-bold text-white"
          >
            Resume Draft
          </button>
          <button
            type="button"
            onClick={onDiscardDraft}
            className="kiosk-focus rounded-[10px] border border-[#0A3678] bg-white px-3 py-1 text-[13px] font-bold text-[#0A3678]"
          >
            Discard
          </button>
        </div>
      )}
    </div>
  );
}
