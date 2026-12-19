import { useEffect, useState } from "react";
import { resetLocalDemoData } from "../api";
import type { BranchSettings } from "../types";
import { Icon } from "./Icon";

export interface SettingsDialogProps {
  value: BranchSettings;
  onSave: (value: BranchSettings) => void;
  onClose: () => void;
}

export function SettingsDialog({ value, onSave, onClose }: SettingsDialogProps) {
  const [draft, setDraft] = useState<BranchSettings>(value);
  const [resetNote, setResetNote] = useState<string | undefined>();

  useEffect(() => {
    setDraft(value);
  }, [value]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="branch-settings-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs print:hidden"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSave(draft);
        }}
        className="kiosk-step-enter max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-[24px] border-2 border-[#0A3678] bg-white p-6 text-[#111827] shadow-2xl md:p-8"
      >
        <div className="flex items-center justify-between gap-4 border-b border-[#DCE4EE] pb-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-[#EBF2FD] text-[#0A3678]">
              <Icon name="settings" size={24} />
            </span>
            <h2
              id="branch-settings-title"
              className="text-[26px] font-black leading-snug text-[#0F172A] md:text-[30px]"
            >
              Branch settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="kiosk-focus flex min-h-12 min-w-12 items-center justify-center rounded-[14px] border border-[#CBD5E1] bg-white text-[#111827] hover:border-[#0A3678]"
          >
            <Icon name="close" size={24} />
          </button>
        </div>

        <div className="mt-6 space-y-4">
          <label className="block text-[17px] font-bold text-[#0F172A]">
            Bank name
            <input
              type="text"
              value={draft.bankName}
              onChange={(event) => setDraft({ ...draft, bankName: event.target.value })}
              className="kiosk-focus mt-1.5 min-h-13 w-full rounded-[14px] border-2 border-[#CBD5E1] bg-[#FFFDF9] px-4 text-[18px] font-semibold text-[#111827]"
            />
          </label>

          <label className="block text-[17px] font-bold text-[#0F172A]">
            Branch name
            <input
              type="text"
              value={draft.branchName}
              onChange={(event) => setDraft({ ...draft, branchName: event.target.value })}
              className="kiosk-focus mt-1.5 min-h-13 w-full rounded-[14px] border-2 border-[#CBD5E1] bg-[#FFFDF9] px-4 text-[18px] font-semibold text-[#111827]"
            />
          </label>

          <label className="block text-[17px] font-bold text-[#0F172A]">
            Branch code
            <input
              type="text"
              value={draft.branchCode}
              onChange={(event) => setDraft({ ...draft, branchCode: event.target.value })}
              className="kiosk-focus mt-1.5 min-h-13 w-full rounded-[14px] border-2 border-[#CBD5E1] bg-[#FFFDF9] px-4 text-[18px] font-semibold text-[#111827]"
            />
          </label>

          <label className="block text-[17px] font-bold text-[#0F172A]">
            Account number length (leave blank if variable)
            <input
              type="number"
              min={1}
              max={24}
              value={draft.accountLength ?? ""}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  accountLength: event.target.value ? Number(event.target.value) : null,
                })
              }
              className="kiosk-focus mt-1.5 min-h-13 w-full rounded-[14px] border-2 border-[#CBD5E1] bg-[#FFFDF9] px-4 text-[18px] font-semibold tabular-nums text-[#111827]"
            />
          </label>
        </div>

        <div className="mt-7 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <button
            type="submit"
            className="kiosk-focus-on-primary flex min-h-14 items-center justify-center gap-2 rounded-[16px] border-2 border-[#0A3678] bg-[#0A3678] px-6 py-3 text-[19px] font-bold text-white hover:bg-[#08295C]"
          >
            <Icon name="check" size={22} />
            <span>Save settings</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="kiosk-focus flex min-h-14 items-center justify-center gap-2 rounded-[16px] border-2 border-[#0A3678] bg-white px-6 py-3 text-[19px] font-bold text-[#0A3678] hover:bg-[#EBF2FD]"
          >
            <Icon name="close" size={22} />
            <span>Cancel</span>
          </button>
        </div>

        <div className="mt-6 border-t border-[#E2E8F0] pt-4">
          <p className="text-[14px] font-bold text-[#475569]">
            Local Demo Sandbox Storage (`slip-saathi-local-db`)
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                void resetLocalDemoData().then(() => {
                  setResetNote("Local demo database reset & re-seeded.");
                });
              }}
              className="kiosk-focus min-h-11 rounded-[12px] border-2 border-[#B91C1C] bg-white px-4 py-2 text-[14px] font-bold text-[#B91C1C] hover:bg-[#FEF2F2]"
            >
              Reset Local Demo Data
            </button>
            {resetNote && <span className="text-[14px] font-bold text-[#15803D]">{resetNote}</span>}
          </div>
        </div>
      </form>
    </div>
  );
}
