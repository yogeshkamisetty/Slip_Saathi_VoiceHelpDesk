import { useState } from "react";
import { ApiHttpError, registerCustomer, type NewAccountResponse } from "../api";
import type { BankBranch, Lang } from "../types";
import { Icon } from "./Icon";

export interface NewAccountFormProps {
  branches: BankBranch[];
  defaultBranchCode: string;
  lang: Lang;
  demoSmsMode?: boolean;
  onCancel: () => void;
  onOpenSmsInbox: (mobile: string) => void;
}

export function NewAccountForm({
  branches,
  defaultBranchCode,
  lang,
  demoSmsMode = true,
  onCancel,
  onOpenSmsInbox,
}: NewAccountFormProps) {
  const [bankCode, setBankCode] = useState(defaultBranchCode || branches[0]?.code || "GSB-0142");
  const [holderName, setHolderName] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [address, setAddress] = useState("");
  const [kycIdType, setKycIdType] = useState<"AADHAAR" | "VOTER_ID" | "PAN">("AADHAAR");
  const [kycIdLast4, setKycIdLast4] = useState("");
  const [accountType, setAccountType] = useState<"SAVINGS" | "JAN_DHAN">("SAVINGS");
  const [initialDeposit, setInitialDeposit] = useState("1000");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [submitted, setSubmitted] = useState<NewAccountResponse | null>(null);

  if (submitted) {
    return (
      <div className="kiosk-card kiosk-step-enter mx-auto w-full max-w-2xl overflow-hidden border-[#15803D]!">
        <div className="flex items-center gap-3 border-b border-[#BBF7D0] bg-[#F0FDF4] px-6 py-4 text-[#15803D]">
          <Icon name="check" size={34} />
          <h2 className="text-[24px] font-black">Account Application Submitted</h2>
        </div>

        <div className="p-6 md:p-8">
          <p className="text-[19px] font-semibold text-[#0F172A]">{submitted.message}</p>

          <dl className="mt-5 divide-y divide-[#E2E8F0] rounded-[16px] border border-[#DCE4EE] bg-[#F8FAFC] p-4 text-[17px]">
            <div className="flex flex-wrap justify-between gap-2 py-2.5">
              <dt className="font-semibold text-[#475569]">Branch</dt>
              <dd className="font-bold text-[#0F172A]">
                {submitted.bankName} ({submitted.branchName})
              </dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2 py-2.5">
              <dt className="font-semibold text-[#475569]">Provisional Account</dt>
              <dd className="font-black tabular-nums text-[#0A3678]">{submitted.maskedAccount}</dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2 py-2.5">
              <dt className="font-semibold text-[#475569]">Registered Mobile</dt>
              <dd className="font-bold tabular-nums">{submitted.maskedMobile}</dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2 py-2.5">
              <dt className="font-semibold text-[#475569]">Status</dt>
              <dd className="rounded-full border border-[#F59E0B] bg-[#FEF3C7] px-3 py-0.5 text-[14px] font-bold text-[#92400E]">
                {submitted.status}
              </dd>
            </div>
          </dl>

          <div className="mt-6 flex flex-wrap gap-3">
            {demoSmsMode && (
              <button
                type="button"
                onClick={() => onOpenSmsInbox(mobileNumber)}
                className="kiosk-focus min-h-13 rounded-[14px] border-2 border-[#0A3678] bg-[#EBF2FD] px-5 py-2.5 text-[17px] font-bold text-[#0A3678] hover:bg-[#DBEAFE]"
              >
                Check Simulated SMS Inbox
              </button>
            )}
            <button
              type="button"
              onClick={onCancel}
              className="kiosk-focus-on-primary min-h-13 rounded-[14px] bg-[#0A3678] px-6 py-2.5 text-[17px] font-bold text-white hover:bg-[#08295C]"
            >
              Back to Customer Dashboard
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setError(undefined);
        setSubmitting(true);
        void registerCustomer({
          bankCode,
          holderName,
          mobileNumber,
          dateOfBirth: dateOfBirth || undefined,
          address,
          kycIdType,
          kycIdLast4,
          accountType,
          initialDeposit: Number(initialDeposit || "0"),
          preferredLang: lang,
        })
          .then((res) => setSubmitted(res))
          .catch((err) => {
            if (err instanceof ApiHttpError) {
              setError(err.serverMessage || err.code);
            } else {
              setError("Could not submit registration.");
            }
          })
          .finally(() => setSubmitting(false));
      }}
      className="kiosk-card kiosk-step-enter mx-auto w-full max-w-3xl overflow-hidden border-[#0A3678]!"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE4EE] bg-[#EBF2FD] px-6 py-4">
        <div>
          <h2 className="text-[24px] font-black text-[#0A3678] md:text-[26px]">
            New Bank Account Registration
          </h2>
          <p className="text-[16px] font-medium text-[#475569]">
            Routed to Sub-Manager &amp; Bank Manager for KYC verification and SMS activation.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="kiosk-focus rounded-[12px] border border-[#CBD5E1] bg-white px-4 py-2 text-[16px] font-bold text-[#334155] hover:border-[#0A3678]"
        >
          ← Back
        </button>
      </div>

      <div className="space-y-6 p-6 md:p-8">
        <fieldset className="space-y-4">
          <legend className="text-[14px] font-black uppercase tracking-wider text-[#0A3678]">
            1. Branch &amp; Account Setup
          </legend>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="block text-[16px] font-bold text-[#0F172A]">
              Sub-Office / Branch
              <select
                value={bankCode}
                onChange={(e) => setBankCode(e.target.value)}
                className="kiosk-focus mt-1.5 min-h-12 w-full rounded-[12px] border-2 border-[#CBD5E1] bg-white px-3 text-[17px] font-semibold"
              >
                {branches.map((b) => (
                  <option key={b.code} value={b.code}>
                    {b.name} — {b.branchName} ({b.code})
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-[16px] font-bold text-[#0F172A]">
              Account Type
              <select
                value={accountType}
                onChange={(e) => setAccountType(e.target.value as "SAVINGS" | "JAN_DHAN")}
                className="kiosk-focus mt-1.5 min-h-12 w-full rounded-[12px] border-2 border-[#CBD5E1] bg-white px-3 text-[17px] font-semibold"
              >
                <option value="SAVINGS">Regular Savings Account</option>
                <option value="JAN_DHAN">PM Jan Dhan Account</option>
              </select>
            </label>
          </div>
        </fieldset>

        <fieldset className="space-y-4 border-t border-[#E2E8F0] pt-5">
          <legend className="text-[14px] font-black uppercase tracking-wider text-[#0A3678]">
            2. Applicant Identity &amp; KYC
          </legend>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="block text-[16px] font-bold text-[#0F172A]">
              Full Name (as per ID) *
              <input
                type="text"
                required
                value={holderName}
                onChange={(e) => setHolderName(e.target.value)}
                placeholder="e.g. KAVITHA RANI"
                className="kiosk-focus mt-1.5 min-h-12 w-full rounded-[12px] border-2 border-[#CBD5E1] bg-[#FFFDF9] px-3 text-[17px] font-semibold uppercase"
              />
            </label>

            <label className="block text-[16px] font-bold text-[#0F172A]">
              10-Digit Mobile Number *
              <input
                type="tel"
                required
                pattern="^[6-9][0-9]{9}$"
                maxLength={10}
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value.replace(/\D/g, "").slice(0, 10))}
                placeholder="e.g. 9876543210"
                className="kiosk-focus mt-1.5 min-h-12 w-full rounded-[12px] border-2 border-[#CBD5E1] bg-[#FFFDF9] px-3 text-[17px] font-semibold tabular-nums"
              />
            </label>

            <label className="block text-[16px] font-bold text-[#0F172A]">
              KYC ID Type *
              <select
                value={kycIdType}
                onChange={(e) => setKycIdType(e.target.value as "AADHAAR" | "VOTER_ID" | "PAN")}
                className="kiosk-focus mt-1.5 min-h-12 w-full rounded-[12px] border-2 border-[#CBD5E1] bg-white px-3 text-[17px] font-semibold"
              >
                <option value="AADHAAR">Aadhaar Card</option>
                <option value="VOTER_ID">Voter ID</option>
                <option value="PAN">PAN Card</option>
              </select>
            </label>

            <label className="block text-[16px] font-bold text-[#0F172A]">
              Last 4 Characters of KYC ID *
              <input
                type="text"
                required
                maxLength={4}
                minLength={4}
                value={kycIdLast4}
                onChange={(e) => setKycIdLast4(e.target.value.toUpperCase().slice(0, 4))}
                placeholder="e.g. 4812"
                className="kiosk-focus mt-1.5 min-h-12 w-full rounded-[12px] border-2 border-[#CBD5E1] bg-[#FFFDF9] px-3 text-[17px] font-semibold uppercase tabular-nums"
              />
            </label>

            <label className="block text-[16px] font-bold text-[#0F172A]">
              Date of Birth
              <input
                type="date"
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                className="kiosk-focus mt-1.5 min-h-12 w-full rounded-[12px] border-2 border-[#CBD5E1] bg-[#FFFDF9] px-3 text-[17px] font-semibold"
              />
            </label>

            <label className="block text-[16px] font-bold text-[#0F172A]">
              Opening Deposit (₹)
              <input
                type="number"
                min={0}
                max={100000}
                value={initialDeposit}
                onChange={(e) => setInitialDeposit(e.target.value)}
                className="kiosk-focus mt-1.5 min-h-12 w-full rounded-[12px] border-2 border-[#CBD5E1] bg-[#FFFDF9] px-3 text-[17px] font-semibold tabular-nums"
              />
            </label>

            <label className="block text-[16px] font-bold text-[#0F172A] md:col-span-2">
              Full Residential Address + PIN Code *
              <textarea
                required
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="e.g. 14-2 GANDHI NAGAR, RAMPUR 522001"
                className="kiosk-focus mt-1.5 w-full rounded-[12px] border-2 border-[#CBD5E1] bg-[#FFFDF9] p-3 text-[17px] font-semibold uppercase"
              />
            </label>
          </div>
        </fieldset>

        {error && (
          <div
            role="alert"
            className="rounded-[14px] border-2 border-[#B91C1C] bg-[#FEF2F2] p-3.5 text-[16px] font-bold text-[#B91C1C]"
          >
            {error}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-3 border-t border-[#E2E8F0] pt-5">
          <button
            type="button"
            onClick={onCancel}
            className="kiosk-focus min-h-13 rounded-[14px] border-2 border-[#CBD5E1] bg-white px-6 py-2.5 text-[17px] font-bold text-[#334155] hover:bg-[#F8FAFC]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="kiosk-focus-on-primary min-h-13 rounded-[14px] bg-[#0A3678] px-7 py-2.5 text-[18px] font-bold text-white shadow-xs transition-colors hover:bg-[#08295C] disabled:opacity-60"
          >
            {submitting ? "Submitting…" : "Submit for Bank Verification"}
          </button>
        </div>
      </div>
    </form>
  );
}
