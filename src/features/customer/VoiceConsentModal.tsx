import { Icon } from "../../components/Icon";
import { createTranslator } from "../../i18n";
import type { Lang } from "../../types";

export interface VoiceConsentModalProps {
  open: boolean;
  lang: Lang;
  onAllow: () => void;
  onUseButtons: () => void;
}

export function VoiceConsentModal({
  open,
  lang,
  onAllow,
  onUseButtons,
}: VoiceConsentModalProps) {
  if (!open) return null;
  const t = createTranslator(lang);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("ui.dpdpBadge")}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
    >
      <div className="kiosk-step-enter w-full max-w-md overflow-hidden rounded-[24px] border-2 border-[#0A3678] bg-white shadow-2xl">
        <div className="flex items-center gap-3 border-b border-[#DCE4EE] bg-[#EBF2FD] px-5 py-4 text-[#0A3678]">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-[#0A3678] text-white">
            <Icon name="mic" size={24} />
          </span>
          <div>
            <h2 className="text-[20px] font-black leading-tight">{t("ui.dpdpTitle")}</h2>
            <p className="text-[13px] font-semibold text-[#475569]">{t("ui.dpdpBadge")}</p>
          </div>
        </div>

        <div className="space-y-3 p-5 text-[15px] text-[#334155]">
          <p className="font-semibold text-[#0F172A]">{t("ui.dpdpLocalAudio")}</p>
          <p>{t("ui.dpdpCloudSpeech")}</p>
          <div className="rounded-[12px] border border-[#F59E0B] bg-[#FEF3C7] p-3 text-[13px] font-bold text-[#92400E]">
            {t("ui.dpdpSafetyWarning")}
          </div>

          <div className="grid grid-cols-1 gap-2.5 pt-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={onAllow}
              className="kiosk-focus-on-primary min-h-12 rounded-[14px] bg-[#0A3678] px-4 py-2.5 text-[15px] font-bold text-white hover:bg-[#08295C]"
            >
              {t("ui.dpdpAllow")}
            </button>
            <button
              type="button"
              onClick={onUseButtons}
              className="kiosk-focus min-h-12 rounded-[14px] border-2 border-[#CBD5E1] bg-white px-4 py-2.5 text-[15px] font-bold text-[#334155] hover:bg-[#F8FAFC]"
            >
              {t("ui.dpdpDecline")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
