import { useState } from "react";
import { ApiHttpError, submitPermissionRequest } from "../../api";
import type { FormDefinitionRecord, PermissionRequestRecord } from "../../data/types";
import type { CustomerSession, Lang } from "../../types";
import { Icon } from "../../components/Icon";

export interface PermissionRequestCardProps {
  form: FormDefinitionRecord;
  branchCode: string;
  lang: Lang;
  customerSession: CustomerSession | null;
  onSubmitted: (req: PermissionRequestRecord) => void;
  onCancel: () => void;
  onOpenMyRequests: () => void;
}

export function PermissionRequestCard({
  form,
  branchCode,
  lang,
  customerSession,
  onSubmitted,
  onCancel,
  onOpenMyRequests,
}: PermissionRequestCardProps) {
  const [applicantName, setApplicantName] = useState(
    customerSession?.verifiedHolderName ?? customerSession?.maskedName.replace(/\*/g, "") ?? "",
  );
  const [mobileNumber, setMobileNumber] = useState("");
  const [requestedAmount, setRequestedAmount] = useState(
    form.code === "withdraw_high" ? "60000" : form.code === "fd" ? "25000" : "",
  );
  const [purposeNote, setPurposeNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [created, setCreated] = useState<PermissionRequestRecord | null>(null);

  if (created) {
    return (
      <div className="kiosk-card kiosk-step-enter mx-auto w-full max-w-xl overflow-hidden border-[#D97706]!">
        <div className="flex items-center gap-3 border-b border-[#FDE68A] bg-[#FEF3C7] px-5 py-4 text-[#92400E]">
          <Icon name="clock" size={28} />
          <div>
            <h2 className="text-[20px] font-black">Permission Request Sent</h2>
            <p className="text-[13px] font-bold">Status: {created.status}</p>
          </div>
        </div>
        <div className="space-y-4 p-5 text-[15px]">
          <p className="font-semibold text-[#0F172A]">
            Your request <strong>{created.id}</strong> for <strong>{form.titleEn}</strong> has been queued to the branch Manager / Sub-Manager (Local Demo Mode).
          </p>
          <p className="rounded-[12px] border border-[#BFDBFE] bg-[#EBF2FD] p-3 text-[14px] font-bold text-[#0A3678]">
            Once approved in <strong>/admin → Permissions</strong>, open <strong>My Requests</strong> to unlock and voice-fill the form (valid 48 hours).
          </p>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={onOpenMyRequests}
              className="kiosk-focus-on-primary min-h-12 rounded-[14px] bg-[#0A3678] px-4 py-2.5 font-bold text-white"
            >
              View My Requests
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="kiosk-focus min-h-12 rounded-[14px] border-2 border-[#CBD5E1] bg-white px-4 py-2.5 font-bold text-[#334155]"
            >
              Back to Services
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
        setBusy(true);
        void submitPermissionRequest({
          formCode: form.code,
          branchCode,
          accountId: customerSession?.accountId,
          maskedAccount: customerSession?.maskedAccount,
          applicantName: applicantName.trim(),
          mobileNumber: mobileNumber.trim() || undefined,
          requestedAmount: requestedAmount ? Number(requestedAmount) : undefined,
          purposeNote: purposeNote.trim() || undefined,
          lang,
        })
          .then((res) => {
            setCreated(res);
            onSubmitted(res);
          })
          .catch((err) => {
            setError(
              err instanceof ApiHttpError ? err.serverMessage || err.code : "Could not submit request.",
            );
          })
          .finally(() => setBusy(false));
      }}
      className="kiosk-card kiosk-step-enter mx-auto w-full max-w-xl overflow-hidden border-[#D97706]!"
    >
      <div className="flex items-center justify-between gap-3 border-b border-[#FDE68A] bg-[#FEF3C7] px-5 py-4">
        <div>
          <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-black text-[#92400E]">
            TIER 2 • APPROVAL REQUIRED
          </span>
          <h2 className="mt-1 text-[21px] font-black text-[#0F172A]">{form.titleEn}</h2>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="kiosk-focus rounded-[10px] border border-[#CBD5E1] bg-white px-3 py-1.5 text-[14px] font-bold text-[#334155]"
        >
          ← Back
        </button>
      </div>

      <div className="space-y-4 p-5 text-[15px]">
        <p className="font-medium text-[#475569]">{form.descriptionEn}</p>

        <label className="block font-bold text-[#0F172A]">
          Applicant Full Name *
          <input
            type="text"
            required
            value={applicantName}
            onChange={(e) => setApplicantName(e.target.value)}
            placeholder="e.g. SAVITRI DEVI"
            className="kiosk-focus mt-1 min-h-12 w-full rounded-[12px] border-2 border-[#CBD5E1] bg-[#FFFDF9] px-3 text-[16px] font-semibold uppercase"
          />
        </label>

        {!customerSession && (
          <label className="block font-bold text-[#0F172A]">
            10-Digit Mobile (for demo SMS status)
            <input
              type="tel"
              maxLength={10}
              value={mobileNumber}
              onChange={(e) => setMobileNumber(e.target.value.replace(/\D/g, "").slice(0, 10))}
              placeholder="e.g. 9848011223"
              className="kiosk-focus mt-1 min-h-12 w-full rounded-[12px] border-2 border-[#CBD5E1] bg-[#FFFDF9] px-3 text-[16px] font-semibold tabular-nums"
            />
          </label>
        )}

        {(form.code === "withdraw_high" || form.code === "fd") && (
          <label className="block font-bold text-[#0F172A]">
            Requested Amount (₹) *
            <input
              type="number"
              required
              min={form.code === "withdraw_high" ? 50001 : 1000}
              value={requestedAmount}
              onChange={(e) => setRequestedAmount(e.target.value)}
              className="kiosk-focus mt-1 min-h-12 w-full rounded-[12px] border-2 border-[#CBD5E1] bg-[#FFFDF9] px-3 text-[16px] font-semibold tabular-nums"
            />
          </label>
        )}

        <label className="block font-bold text-[#0F172A]">
          Brief Reason / Note
          <textarea
            rows={2}
            value={purposeNote}
            onChange={(e) => setPurposeNote(e.target.value)}
            placeholder="e.g. Medical expense / moving to new village / 2-year FD"
            className="kiosk-focus mt-1 w-full rounded-[12px] border-2 border-[#CBD5E1] bg-[#FFFDF9] p-3 text-[15px] font-medium"
          />
        </label>

        {error && (
          <div role="alert" className="rounded-[12px] border-2 border-[#B91C1C] bg-[#FEF2F2] p-3 font-bold text-[#B91C1C]">
            {error}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="kiosk-focus min-h-12 rounded-[12px] border-2 border-[#CBD5E1] bg-white px-5 font-bold text-[#334155]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="kiosk-focus-on-primary min-h-12 rounded-[12px] bg-[#D97706] px-6 font-bold text-white hover:bg-[#B45309] disabled:opacity-60"
          >
            {busy ? "Sending…" : "Request Bank Permission"}
          </button>
        </div>
      </div>
    </form>
  );
}
