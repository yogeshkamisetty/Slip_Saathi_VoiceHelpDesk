import { useEffect, useState } from "react";
import type { BranchSettings } from "../types";
import { Icon } from "./Icon";

export interface SettingsDialogProps {
  value: BranchSettings;
  onSave: (value: BranchSettings) => void;
  onClose: () => void;
}

export function SettingsDialog({ value, onSave, onClose }: SettingsDialogProps) {
  const [draft, setDraft] = useState<BranchSettings>(value);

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
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4 print:hidden"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSave(draft);
        }}
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-[20px] border-2 border-[#E5E7EB] bg-white p-6 text-[#111827] md:p-8"
      >
        <div className="flex items-center justify-between gap-4 border-b-2 border-[#E5E7EB] pb-4">
          <h2
            id="branch-settings-title"
            className="text-[32px] font-bold leading-snug md:text-[36px]"
          >
            Branch settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="kiosk-focus flex min-h-16 min-w-16 items-center justify-center rounded-[20px] border-2 border-[#E5E7EB] bg-white text-[#111827] hover:border-[#0B3D91]"
          >
            <Icon name="close" size={30} />
          </button>
        </div>

        <div className="mt-6 space-y-5">
          <label className="block text-[20px] font-bold">
            Bank name
            <input
              type="text"
              value={draft.bankName}
              onChange={(event) => setDraft({ ...draft, bankName: event.target.value })}
              className="kiosk-focus mt-2 min-h-16 w-full rounded-[20px] border-2 border-[#4B5563] bg-white px-4 text-[20px] font-normal text-[#111827]"
            />
          </label>

          <label className="block text-[20px] font-bold">
            Branch name
            <input
              type="text"
              value={draft.branchName}
              onChange={(event) => setDraft({ ...draft, branchName: event.target.value })}
              className="kiosk-focus mt-2 min-h-16 w-full rounded-[20px] border-2 border-[#4B5563] bg-white px-4 text-[20px] font-normal text-[#111827]"
            />
          </label>

          <label className="block text-[20px] font-bold">
            Branch code
            <input
              type="text"
              value={draft.branchCode}
              onChange={(event) => setDraft({ ...draft, branchCode: event.target.value })}
              className="kiosk-focus mt-2 min-h-16 w-full rounded-[20px] border-2 border-[#4B5563] bg-white px-4 text-[20px] font-normal text-[#111827]"
            />
          </label>

          <label className="block text-[20px] font-bold">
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
              className="kiosk-focus mt-2 min-h-16 w-full rounded-[20px] border-2 border-[#4B5563] bg-white px-4 text-[20px] font-normal text-[#111827]"
            />
          </label>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <button
            type="submit"
            className="kiosk-focus-on-primary flex min-h-16 items-center justify-center gap-2 rounded-[20px] border-2 border-[#0B3D91] bg-[#0B3D91] px-6 py-4 text-[22px] font-bold text-white hover:bg-[#082f70]"
          >
            <Icon name="check" size={26} />
            <span>Save settings</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="kiosk-focus flex min-h-16 items-center justify-center gap-2 rounded-[20px] border-2 border-[#0B3D91] bg-white px-6 py-4 text-[22px] font-bold text-[#0B3D91] hover:bg-[#EFF6FF]"
          >
            <Icon name="close" size={26} />
            <span>Cancel</span>
          </button>
        </div>
      </form>
    </div>
  );
}
