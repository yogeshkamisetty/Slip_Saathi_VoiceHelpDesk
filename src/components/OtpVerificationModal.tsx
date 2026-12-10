import { useEffect, useState } from "react";
import { ApiHttpError, lookupCustomer, sendOtp, verifyOtp, type OtpSendResponse, type OtpVerifyResponse } from "../api";
import type { CustomerSession } from "../types";
import { Icon } from "./Icon";

export interface OtpVerificationModalProps {
  customer: CustomerSession | null;
  accountDigitsHint?: string;
  purpose: "WITHDRAW" | "FD" | "ADDRESS_CHANGE" | "BALANCE";
  onVerified: (result: OtpVerifyResponse, resolvedCustomer: CustomerSession) => void;
  onCancel: () => void;
  onOpenSmsInbox: () => void;
}

export function OtpVerificationModal({
  customer: initialCustomer,
  accountDigitsHint,
  purpose,
  onVerified,
  onCancel,
  onOpenSmsInbox,
}: OtpVerificationModalProps) {
  const [customer, setCustomer] = useState<CustomerSession | null>(initialCustomer);
  const [identifierInput, setIdentifierInput] = useState(accountDigitsHint || "");
  const [challenge, setChallenge] = useState<OtpSendResponse | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    let active = true;
    const init = async () => {
      let target = initialCustomer;
      if (!target && accountDigitsHint && /^\d{10,18}$/.test(accountDigitsHint)) {
        try {
          target = await lookupCustomer(accountDigitsHint);
          if (active) setCustomer(target);
        } catch {
          // Ask user to enter account/mobile manually below
        }
      }
      if (target && !challenge) {
        setBusy(true);
        try {
          const sent = await sendOtp(target.accountId, purpose);
          if (active) setChallenge(sent);
        } catch (err) {
          if (active) {
            setError(err instanceof ApiHttpError ? err.serverMessage || err.code : "Could not send OTP.");
          }
        } finally {
          if (active) setBusy(false);
        }
      }
    };
    void init();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLookupAndSend = async () => {
    setError(undefined);
    setBusy(true);
    try {
      const found = await lookupCustomer(identifierInput.trim());
      setCustomer(found);
      const sent = await sendOtp(found.accountId, purpose);
      setChallenge(sent);
    } catch (err) {
      setError(err instanceof ApiHttpError ? err.serverMessage || err.code : "Account not found.");
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async () => {
    if (!challenge || !customer) return;
    setError(undefined);
    setBusy(true);
    try {
      const res = await verifyOtp(challenge.challengeId, otpCode.trim());
      onVerified(res, {
        ...customer,
        verifiedHolderName: res.holderName,
        availableBalance: res.availableBalance,
      });
    } catch (err) {
      setError(err instanceof ApiHttpError ? err.serverMessage || err.code : "Invalid OTP.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Mobile OTP Verification"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
    >
      <div className="w-full max-w-lg rounded-[24px] border-4 border-[#0B3D91] bg-white p-6 shadow-2xl">
        <div className="flex items-center gap-3 text-[#0B3D91]">
          <Icon name="warning" size={32} />
          <h2 className="text-[26px] font-black">Mobile OTP Verification</h2>
        </div>

        <p className="mt-2 text-[17px] font-medium text-[#4B5563]">
          For your security, {purpose.replace("_", " ")} requires a 6-digit OTP sent to your registered mobile number.
        </p>

        {!customer || !challenge ? (
          <div className="mt-4 space-y-3">
            <label className="block text-[17px] font-bold">
              Confirm Account or 10-digit Mobile Number
              <input
                type="text"
                value={identifierInput}
                onChange={(e) => setIdentifierInput(e.target.value)}
                placeholder="e.g. 9848011223 or 123456784521"
                className="mt-1 min-h-14 w-full rounded-[14px] border-2 border-[#0B3D91] px-4 text-[20px] font-bold"
              />
            </label>
            <button
              type="button"
              disabled={busy || identifierInput.trim().length < 10}
              onClick={() => void handleLookupAndSend()}
              className="min-h-14 w-full rounded-[14px] bg-[#0B3D91] px-5 py-3 text-[19px] font-bold text-white disabled:opacity-50"
            >
              {busy ? "Sending OTP…" : "Send OTP to Registered Mobile"}
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="rounded-[14px] border border-[#BFDBFE] bg-[#EFF6FF] p-3 text-[17px] font-bold text-[#0B3D91]">
              OTP sent to mobile <span className="underline">{challenge.maskedMobile}</span> ({customer.maskedAccount})
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onOpenSmsInbox}
                className="rounded-[12px] border-2 border-[#F59E0B] bg-[#FEF3C7] px-3 py-1.5 text-[15px] font-bold text-[#92400E]"
              >
                Open Demo SMS Inbox
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleLookupAndSend()}
                className="text-[15px] font-bold text-[#0B3D91] underline"
              >
                Resend OTP
              </button>
            </div>

            <label className="block text-[18px] font-bold">
              Enter 6-Digit OTP
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="6-digit OTP"
                className="mt-1 min-h-16 w-full rounded-[14px] border-2 border-[#0B3D91] px-4 text-center text-[32px] font-black tracking-[0.35em]"
              />
            </label>

            <button
              type="button"
              disabled={busy || otpCode.length !== 6}
              onClick={() => void handleVerify()}
              className="min-h-14 w-full rounded-[14px] bg-[#15803D] px-5 py-3 text-[20px] font-bold text-white hover:bg-[#166534] disabled:opacity-50"
            >
              {busy ? "Verifying…" : "Verify OTP & Authorize"}
            </button>
          </div>
        )}

        {error && (
          <div role="alert" className="mt-4 rounded-[12px] border-2 border-[#B91C1C] bg-[#FEF2F2] p-3 text-[16px] font-bold text-[#B91C1C]">
            {error}
          </div>
        )}

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-[12px] border border-[#CBD5E1] px-4 py-2 text-[17px] font-bold text-[#374151]"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
