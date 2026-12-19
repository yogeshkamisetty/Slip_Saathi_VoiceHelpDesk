import type { TFn } from "../types";
import { Icon } from "./Icon";

export interface KioskUtilityBarProps {
  t: TFn;
  previewMode: boolean;
  demoSmsMode: boolean;
  testModeOpen: boolean;
  kioskLayout?: boolean;
  highContrast?: boolean;
  simulatedOffline?: boolean;
  onRetryHealth: () => void;
  onOpenSmsInbox: () => void;
  onOpenVoiceDoctor?: () => void;
  onToggleLayout?: () => void;
  onToggleHighContrast?: () => void;
  onToggleSimulatedOffline?: () => void;
  onToggleTestMode: () => void;
  onOpenAdmin: () => void;
}

export function KioskUtilityBar({
  t,
  previewMode,
  demoSmsMode,
  testModeOpen,
  kioskLayout = false,
  highContrast = false,
  simulatedOffline = false,
  onRetryHealth,
  onOpenSmsInbox,
  onOpenVoiceDoctor,
  onToggleLayout,
  onToggleHighContrast,
  onToggleSimulatedOffline,
  onToggleTestMode,
  onOpenAdmin,
}: KioskUtilityBarProps) {
  return (
    <footer className="z-30 border-t border-[#DCE4EE] bg-white/95 px-3 py-2 backdrop-blur-sm sm:px-4 md:sticky md:bottom-0 print:hidden">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {previewMode && (
            <div
              role="status"
              className="flex flex-wrap items-center gap-2 rounded-[12px] border border-[#F59E0B] bg-[#FEF3C7] px-3 py-1 text-[13px] font-bold text-[#92400E]"
            >
              <Icon name="warning" size={16} className="shrink-0" />
              <span>{t("ui.previewNoServer")}</span>
              <button
                type="button"
                onClick={onRetryHealth}
                className="kiosk-focus rounded-[8px] border border-[#92400E]/40 bg-white px-2.5 py-0.5 text-[12px] font-bold text-[#92400E] hover:bg-[#FFFBEB]"
              >
                Retry
              </button>
            </div>
          )}

          {demoSmsMode && (
            <button
              type="button"
              onClick={onOpenSmsInbox}
              className="kiosk-focus flex min-h-10 items-center gap-1.5 rounded-[12px] border border-[#F59E0B] bg-[#FEF3C7] px-3 py-1 text-[13px] font-bold text-[#92400E] transition-colors hover:bg-[#FDE68A]"
            >
              <Icon name="phone" size={16} />
              <span>{t("ui.demoSmsInboxBtn")}</span>
            </button>
          )}

          {onOpenVoiceDoctor && (
            <button
              type="button"
              onClick={onOpenVoiceDoctor}
              className="kiosk-focus flex min-h-10 items-center gap-1.5 rounded-[12px] border border-[#0A3678]/40 bg-[#EBF2FD] px-3 py-1 text-[13px] font-bold text-[#0A3678] hover:bg-[#DBEAFE]"
            >
              <Icon name="shield" size={15} />
              <span>Voice Check</span>
            </button>
          )}
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {onToggleHighContrast && (
            <button
              type="button"
              onClick={onToggleHighContrast}
              aria-pressed={highContrast}
              title="Toggle larger text & high contrast"
              className={`kiosk-focus flex min-h-10 items-center gap-1 rounded-[12px] border-2 px-3 py-1 text-[13px] font-black ${
                highContrast
                  ? "border-black bg-black text-white"
                  : "border-[#0A3678] bg-white text-[#0A3678]"
              }`}
            >
              <span>A+</span>
            </button>
          )}

          {onToggleSimulatedOffline && (
            <button
              type="button"
              onClick={onToggleSimulatedOffline}
              aria-pressed={simulatedOffline}
              title="Simulate Village Offline Mode"
              className={`kiosk-focus flex min-h-10 items-center gap-1 rounded-[12px] border-2 px-3 py-1 text-[13px] font-bold ${
                simulatedOffline
                  ? "border-[#B45309] bg-[#FEF3C7] text-[#92400E]"
                  : "border-[#CBD5E1] bg-white text-[#334155]"
              }`}
            >
              <span>{simulatedOffline ? "Village Offline: ON" : "Offline Demo"}</span>
            </button>
          )}

          {onToggleLayout && (
            <button
              type="button"
              onClick={onToggleLayout}
              className="kiosk-focus hidden min-h-10 items-center gap-1.5 rounded-[12px] border border-[#CBD5E1] bg-white px-3 py-1 text-[13px] font-bold text-[#334155] sm:flex"
            >
              <span>{kioskLayout ? "Mobile View" : "Kiosk View"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleTestMode}
            className={`kiosk-focus-on-primary flex min-h-10 items-center gap-1.5 rounded-[12px] border-2 px-3 py-1 text-[13px] font-bold transition-colors sm:px-3.5 ${
              testModeOpen
                ? "border-[#D97706] bg-[#FEF3C7] text-[#92400E]"
                : "border-[#0A3678] bg-[#0A3678] text-white hover:bg-[#08295C]"
            }`}
          >
            <Icon name="mic" size={16} />
            <span>{testModeOpen ? t("closeTestModeBtn") : t("testModeBtn")}</span>
          </button>

          <button
            type="button"
            onClick={onOpenAdmin}
            className="kiosk-focus flex min-h-10 items-center gap-1.5 rounded-[12px] border-2 border-[#0A3678] bg-white px-3 py-1 text-[13px] font-bold text-[#0A3678] transition-colors hover:bg-[#EBF2FD] sm:px-3.5"
          >
            <Icon name="staff" size={16} />
            <span>{t("ui.bankPortalBtn")}</span>
          </button>
        </div>
      </div>
    </footer>
  );
}
