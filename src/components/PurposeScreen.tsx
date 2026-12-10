import type { BankBranch, BranchSettings, CustomerSession, FlowType, TFn } from "../types";
import { ChoiceButtons } from "./ChoiceButtons";
import { Icon } from "./Icon";

export interface PurposeScreenProps {
  t: TFn;
  branches: BankBranch[];
  selectedBranch: BranchSettings;
  customerSession: CustomerSession | null;
  lookupInput: string;
  lookupBusy: boolean;
  lookupError?: string;
  onLookupInputChange: (value: string) => void;
  onLookupSubmit: () => void;
  onSwitchCustomer: () => void;
  onSelectBranch: (branch: BankBranch) => void;
  onStartOpenAccount: () => void;
  onChoosePurpose: (choice: FlowType | "other") => void;
}

export function PurposeScreen({
  t,
  branches,
  selectedBranch,
  customerSession,
  lookupInput,
  lookupBusy,
  lookupError,
  onLookupInputChange,
  onLookupSubmit,
  onSwitchCustomer,
  onSelectBranch,
  onStartOpenAccount,
  onChoosePurpose,
}: PurposeScreenProps) {
  const branchOptions =
    branches.length > 0
      ? branches
      : [
          {
            code: selectedBranch.branchCode,
            name: selectedBranch.bankName,
            branchName: selectedBranch.branchName,
            city: "",
            ifscPrefix: "",
            zoneCode: "",
            accountLength: selectedBranch.accountLength ?? 12,
          },
        ];

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <div className="kiosk-card grid grid-cols-1 gap-5 p-5 lg:grid-cols-[1.25fr_1fr]">
        <div>
          <p className="text-[19px] font-black text-[#0A3678]">{t("ui.lookupHeading")}</p>
          <p className="mt-1 text-[15px] font-medium text-[#475569]">{t("ui.lookupHint")}</p>

          {customerSession ? (
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 rounded-[16px] border-2 border-[#15803D] bg-[#F0FDF4] p-4">
              <div>
                <p className="text-[18px] font-black text-[#15803D]">
                  {customerSession.maskedName} •{" "}
                  <span className="tabular-nums">{customerSession.maskedAccount}</span>
                </p>
                <p className="mt-0.5 text-[15px] font-semibold text-[#334155]">
                  {customerSession.branchName} • <strong>{customerSession.status}</strong> •{" "}
                  {customerSession.maskedMobile}
                </p>
                {customerSession.status !== "ACTIVE" && (
                  <p className="mt-1 text-[15px] font-bold text-[#B91C1C]">
                    {t("ui.pendingKycBlock")}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={onSwitchCustomer}
                className="kiosk-focus rounded-[12px] border border-[#334155] bg-white px-3.5 py-2 text-[15px] font-bold text-[#0F172A] hover:bg-[#F8FAFC]"
              >
                {t("ui.switchCustomer")}
              </button>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onLookupSubmit();
              }}
              className="mt-3 flex flex-wrap gap-2.5"
            >
              <input
                type="text"
                value={lookupInput}
                onChange={(e) => onLookupInputChange(e.target.value)}
                placeholder={t("ui.lookupPlaceholder")}
                aria-label={t("ui.lookupHeading")}
                className="kiosk-focus min-h-13 flex-1 rounded-[14px] border-2 border-[#0A3678] bg-[#FFFDF9] px-4 text-[18px] font-bold tabular-nums text-[#0F172A]"
              />
              <button
                type="submit"
                disabled={lookupBusy || lookupInput.trim().length < 10}
                className="kiosk-focus-on-primary flex min-h-13 items-center gap-2 rounded-[14px] bg-[#0A3678] px-5 py-2 text-[18px] font-bold text-white transition-colors hover:bg-[#08295C] disabled:opacity-50"
              >
                <Icon name="search" size={20} />
                <span>{lookupBusy ? t("ui.checking") : t("ui.fetchDetails")}</span>
              </button>
            </form>
          )}

          {lookupError && (
            <p role="alert" className="mt-2.5 text-[16px] font-bold text-[#B91C1C]">
              {lookupError}
            </p>
          )}
        </div>

        <div className="flex flex-col justify-between gap-3.5 border-t border-[#DCE4EE] pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5">
          <label className="block text-[16px] font-bold text-[#334155]">
            {t("ui.branchLabel")}
            <select
              value={selectedBranch.branchCode}
              onChange={(e) => {
                const found = branches.find((b) => b.code === e.target.value);
                if (found) onSelectBranch(found);
              }}
              className="kiosk-focus mt-1.5 min-h-12 w-full rounded-[14px] border-2 border-[#CBD5E1] bg-white px-3 text-[16px] font-bold text-[#0F172A]"
            >
              {branchOptions.map((b) => (
                <option key={b.code} value={b.code}>
                  {b.name} — {b.branchName} ({b.code})
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={onStartOpenAccount}
            className="kiosk-focus flex min-h-13 items-center justify-center gap-2 rounded-[14px] border-2 border-[#F59E0B] bg-[#FEF3C7] px-4 py-2.5 text-[17px] font-black text-[#92400E] transition-colors hover:bg-[#FDE68A]"
          >
            <Icon name="name" size={22} />
            <span>{t("ui.openAccountBtn")}</span>
          </button>
        </div>
      </div>

      <ChoiceButtons
        options={[
          { id: "deposit", label: t("choiceDeposit"), icon: "deposit" },
          { id: "withdraw", label: t("choiceWithdraw"), icon: "withdraw", badge: "OTP" },
          { id: "fd", label: t("choiceFd"), icon: "fd" },
          { id: "address", label: t("choiceAddress"), icon: "address" },
          { id: "other", label: t("choiceOther"), icon: "other" },
        ]}
        onChoose={onChoosePurpose}
      />

      <section
        aria-label={t("comingSoonHeading")}
        className="mx-auto w-full max-w-5xl rounded-[20px] border border-dashed border-[#CBD5E1] bg-white/70 p-4 md:p-5"
      >
        <p className="mb-3 flex items-center gap-2 text-[17px] font-bold text-[#475569]">
          <Icon name="clock" size={20} className="shrink-0 text-[#0A3678]" />
          <span>{t("comingSoonHeading")}</span>
        </p>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            t("comingPassbook"),
            t("comingNominee"),
            t("comingCheque"),
            t("comingKyc"),
          ].map((serviceLabel) => (
            <div
              key={serviceLabel}
              aria-disabled="true"
              className="flex flex-col justify-between gap-2 rounded-[14px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 opacity-85"
            >
              <span className="text-[17px] font-bold leading-snug text-[#334155]">
                {serviceLabel}
              </span>
              <span className="inline-flex w-fit items-center rounded-full border border-[#F59E0B]/60 bg-[#FEF3C7] px-2.5 py-0.5 text-[13px] font-bold text-[#92400E]">
                {t("comingSoon")}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
