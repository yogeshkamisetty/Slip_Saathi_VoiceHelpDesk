import { useState } from "react";
import { ApiHttpError, registerCustomer, type NewAccountResponse } from "../api";
import type { BankBranch, Lang } from "../types";
import { Icon } from "./Icon";

export interface NewAccountFormProps {
  branches: BankBranch[];
  defaultBranchCode: string;
  lang: Lang;
  onCancel: () => void;
  onOpenSmsInbox: (mobile: string) => void;
}

export function NewAccountForm({
  branches,
  defaultBranchCode,
  lang,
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
      <div className="mx-auto w-full max-w-2xl rounded-[24px] border-2 border-[#15803D] bg-white p-6 md:p-8">
        <div className="flex items-center gap-3 text-[#15803D]">
          <Icon name="check" size={40} />
          <h2 className="text-[28px] font-black">Account Application Submitted</h2>
        </div>

        <p className="mt-3 text-[20px] font-semibold text-[#111827]">{submitted.message}</p>

        <dl className="mt-5 divide-y divide-[#E5E7EB] rounded-[16px] border border-[#E5E7EB] bg-[#F8FAFC] p-4 text-[18px]">
          <div className="flex justify-between py-2">
            <dt className="font-semibold text-[#4B5563]">Branch</dt>
            <dd className="font-bold">{submitted.bankName} ({submitted.branchName})</dd>
          </div>
          <div className="flex justify-between py-2">
            <dt className="font-semibold text-[#4B5563]">Provisional Account</dt>
            <dd className="font-bold text-[#0B3D91]">{submitted.maskedAccount}</dd>
          </div>
          <div className="flex justify-between py-2">
            <dt className="font-semibold text-[#4B5563]">Registered Mobile</dt>
            <dd className="font-bold">{submitted.maskedMobile}</dd>
          </div>
          <div className="flex justify-between py-2">
            <dt className="font-semibold text-[#4B5563]">Status</dt>
            <dd className="rounded-full bg-[#FEF3C7] px-3 py-0.5 font-bold text-[#92400E]">
              {submitted.status}
            </dd>
          </div>
        </dl>

        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onOpenSmsInbox(mobileNumber)}
            className="kiosk-focus min-h-14 rounded-[16px] border-2 border-[#0B3D91] bg-[#EFF6FF] px-5 py-3 text-[18px] font-bold text-[#0B3D91]"
          >
            Check Demo SMS Inbox
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="kiosk-focus-on-primary min-h-14 rounded-[16px] bg-[#0B3D91] px-6 py-3 text-[18px] font-bold text-white"
          >
            Back to Customer Dashboard
          </button>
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
      className="mx-auto w-full max-w-3xl rounded-[24px] border-2 border-[#0B3D91] bg-white p-6 md:p-8"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#E5E7EB] pb-4">
        <div>
          <h2 className="text-[28px] font-black text-[#0B3D91]">New Bank Account Registration</h2>
          <p className="text-[18px] font-medium text-[#4B5563]">
            Sent to Sub-Manager &amp; Bank Manager for KYC verification and SMS activation.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-[14px] border-2 border-[#CBD5E1] px-4 py-2 text-[18px] font-bold text-[#374151]"
        >
          ← Back
        </button>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
        <label className="block text-[17px] font-bold">
          Sub-Office / Branch
          <select
            value={bankCode}
            onChange={(e) => setBankCode(e.target.value)}
            className="mt-1 min-h-13 w-full rounded-[14px] border-2 border-[#94A3B8] px-3 text-[18px]"
          >
            {branches.map((b) => (
              <option key={b.code} value={b.code}>
                {b.name} — {b.branchName} ({b.code})
              </option>
            ))}
          </select>
        </label>

        <label className="block text-[17px] font-bold">
          Account Type
          <select
            value={accountType}
            onChange={(e) => setAccountType(e.target.value as "SAVINGS" | "JAN_DHAN")}
            className="mt-1 min-h-13 w-full rounded-[14px] border-2 border-[#94A3B8] px-3 text-[18px]"
          >
            <option value="SAVINGS">Regular Savings Account</option>
            <option value="JAN_DHAN">PM Jan Dhan Account</option>
          </select>
        </label>

        <label className="block text-[17px] font-bold">
          Full Name (as per ID) *
          <input
            type="text"
            required
            value={holderName}
            onChange={(e) => setHolderName(e.target.value)}
            placeholder="e.g. KAVITHA RANI"
            className="mt-1 min-h-13 w-full rounded-[14px] border-2 border-[#94A3B8] px-3 text-[18px] uppercase"
          />
        </label>

        <label className="block text-[17px] font-bold">
          10-Digit Mobile Number *
          <input
            type="tel"
            required
            pattern="^[6-9][0-9]{9}$"
            maxLength={10}
            value={mobileNumber}
            onChange={(e) => setMobileNumber(e.target.value.replace(/\D/g, "").slice(0, 10))}
            placeholder="e.g. 9876543210"
            className="mt-1 min-h-13 w-full rounded-[14px] border-2 border-[#94A3B8] px-3 text-[18px]"
          />
        </label>

        <label className="block text-[17px] font-bold">
          KYC ID Type *
          <select
            value={kycIdType}
            onChange={(e) => setKycIdType(e.target.value as "AADHAAR" | "VOTER_ID" | "PAN")}
            className="mt-1 min-h-13 w-full rounded-[14px] border-2 border-[#94A3B8] px-3 text-[18px]"
          >
            <option value="AADHAAR">Aadhaar Card</option>
            <option value="VOTER_ID">Voter ID</option>
            <option value="PAN">PAN Card</option>
          </select>
        </label>

        <label className="block text-[17px] font-bold">
          Last 4 Characters of KYC ID *
          <input
            type="text"
            required
            maxLength={4}
            minLength={4}
            value={kycIdLast4}
            onChange={(e) => setKycIdLast4(e.target.value.toUpperCase().slice(0, 4))}
            placeholder="e.g. 4812"
            className="mt-1 min-h-13 w-full rounded-[14px] border-2 border-[#94A3B8] px-3 text-[18px] uppercase"
          />
        </label>

        <label className="block text-[17px] font-bold">
          Date of Birth
          <input
            type="date"
            value={dateOfBirth}
            onChange={(e) => setDateOfBirth(e.target.value)}
            className="mt-1 min-h-13 w-full rounded-[14px] border-2 border-[#94A3B8] px-3 text-[18px]"
          />
        </label>

        <label className="block text-[17px] font-bold">
          Opening Deposit (₹)
          <input
            type="number"
            min={0}
            max={100000}
            value={initialDeposit}
            onChange={(e) => setInitialDeposit(e.target.value)}
            className="mt-1 min-h-13 w-full rounded-[14px] border-2 border-[#94A3B8] px-3 text-[18px]"
          />
        </label>

        <label className="block text-[17px] font-bold md:col-span-2">
          Full Residential Address + PIN Code *
          <textarea
            required
            rows={2}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="e.g. 14-2 GANDHI NAGAR, RAMPUR 522001"
            className="mt-1 w-full rounded-[14px] border-2 border-[#94A3B8] p-3 text-[18px] uppercase"
          />
        </label>
      </div>

      {error && (
        <div role="alert" className="mt-4 rounded-[14px] border-2 border-[#B91C1C] bg-[#FEF2F2] p-3 text-[17px] font-bold text-[#B91C1C]">
          {error}
        </div>
      )}

      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="min-h-14 rounded-[16px] border-2 border-[#CBD5E1] px-6 py-3 text-[18px] font-bold text-[#374151]"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="min-h-14 rounded-[16px] bg-[#0B3D91] px-8 py-3 text-[20px] font-bold text-white hover:bg-[#082f70] disabled:opacity-60"
        >
          {submitting ? "Submitting…" : "Submit for Bank Verification"}
        </button>
      </div>
    </form>
  );
}
