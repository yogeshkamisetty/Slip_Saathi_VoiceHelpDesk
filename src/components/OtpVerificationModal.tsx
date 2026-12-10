import { useEffect, useState } from "react";
import {
  ApiHttpError,
  lookupCustomer,
  sendOtp,
  verifyOtp,
  type OtpSendResponse,
  type OtpVerifyResponse,
} from "../api";
import type { CustomerSession } from "../types";
import { Icon } from "./Icon";

export interface OtpVerificationModalProps {
  customer: CustomerSession | null;
  accountDigitsHint?: string;
  purpose: "WITHDRAW" | "FD" | "ADDRESS_CHANGE" | "BALANCE";
  demoSmsMode?: boolean;
  onVerified: (result: OtpVerifyResponse, resolvedCustomer: CustomerSession) => void;
  onCancel: () => void;
  onOpenSmsInbox: () => void;
}

export function OtpVerificationModal({
  customer: initialCustomer,
  accountDigitsHint,
  purpose,
  demoSmsMode = true,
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
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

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
            setError(
              err instanceof ApiHttpError ? err.serverMessage || err.code : "Could not send OTP.",
            );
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

  const hasChallenge = Boolean(customer && challenge);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Mobile OTP Verification"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
    >
      <div className="kiosk-step-enter w-full max-w-lg overflow-hidden rounded-[24px] border-2 border-[#0A3678] bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-[#DCE4EE] bg-[#EBF2FD] px-6 py-4">
          <div className="flex items-center gap-3 text-[#0A3678]">
            <span className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-[#0A3678] text-white">
              <Icon name="shield" size={24} />
            </span>
            <div>
              <h2 className="text-[22px] font-black leading-tight">Mobile OTP Verification</h2>
              <p className="text-[14px] font-semibold text-[#475569]">
                Step {hasChallenge ? "2 of 2 • Enter OTP" : "1 of 2 • Confirm Mobile / Account"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            aria-label="Close OTP dialog"
            className="kiosk-focus flex h-10 w-10 items-center justify-center rounded-[12px] border border-[#CBD5E1] bg-white text-[#334155] hover:border-[#0A3678]"
          >
            <Icon name="close" size={20} />
          </button>
        </div>

        <div className="p-6">
          <p className="text-[16px] font-medium text-[#475569]">
            For your protection, <strong>{purpose.replace("_", " ")}</strong> requires a 6-digit
            one-time password sent to your registered mobile number.
          </p>

          {!hasChallenge ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!busy && identifierInput.trim().length >= 10) {
                  void handleLookupAndSend();
                }
              }}
              className="mt-4 space-y-3.5"
            >
              <label className="block text-[16px] font-bold text-[#0F172A]">
                Confirm Account or 10-digit Mobile Number
                <input
                  type="text"
                  value={identifierInput}
                  onChange={(e) => setIdentifierInput(e.target.value)}
                  placeholder="e.g. 9848011223 or 123456784521"
                  className="kiosk-focus mt-1.5 min-h-13 w-full rounded-[14px] border-2 border-[#0A3678] bg-[#FFFDF9] px-4 text-[19px] font-bold tabular-nums"
                />
              </label>
              <button
                type="submit"
                disabled={busy || identifierInput.trim().length < 10}
                className="kiosk-focus-on-primary min-h-13 w-full rounded-[14px] bg-[#0A3678] px-5 py-3 text-[18px] font-bold text-white transition-colors hover:bg-[#08295C] disabled:opacity-50"
              >
                {busy ? "Sending OTP…" : "Send OTP to Registered Mobile"}
              </button>
            </form>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!busy && otpCode.length === 6) {
                  void handleVerify();
                }
              }}
              className="mt-4 space-y-4"
            >
              <div className="rounded-[14px] border border-[#BFDBFE] bg-[#EBF2FD] p-3.5 text-[16px] font-bold text-[#0A3678]">
                OTP sent to mobile <span className="underline">{challenge?.maskedMobile}</span> (
                <span className="tabular-nums">{customer?.maskedAccount}</span>)
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                {demoSmsMode ? (
                  <button
                    type="button"
                    onClick={onOpenSmsInbox}
                    className="kiosk-focus rounded-[12px] border border-[#F59E0B] bg-[#FEF3C7] px-3 py-1.5 text-[15px] font-bold text-[#92400E] hover:bg-[#FDE68A]"
                  >
                    Open Simulated SMS Inbox
                  </button>
                ) : (
                  <span className="text-[14px] font-semibold text-[#475569]">
                    Check SMS on your registered phone
                  </span>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleLookupAndSend()}
                  className="kiosk-focus rounded-[8px] px-2 py-1 text-[15px] font-bold text-[#0A3678] underline hover:bg-[#EBF2FD]"
                >
                  Resend OTP
                </button>
              </div>

              <label className="block text-[17px] font-bold text-[#0F172A]">
                Enter 6-Digit OTP
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  autoFocus
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="• • • • • •"
                  className="kiosk-focus mt-1.5 min-h-16 w-full rounded-[14px] border-2 border-[#0A3678] bg-[#FFFDF9] px-4 text-center font-mono text-[32px] font-black tracking-[0.35em] tabular-nums"
                />
              </label>

              <button
                type="submit"
                disabled={busy || otpCode.length !== 6}
                className="kiosk-focus-on-primary min-h-14 w-full rounded-[14px] bg-[#15803D] px-5 py-3 text-[19px] font-bold text-white shadow-xs transition-colors hover:bg-[#166534] disabled:opacity-50"
              >
                {busy ? "Verifying…" : "Verify OTP & Authorize"}
              </button>
            </form>
          )}

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-[12px] border-2 border-[#B91C1C] bg-[#FEF2F2] p-3 text-[16px] font-bold text-[#B91C1C]"
            >
              {error}
            </div>
          )}

          <div className="mt-5 flex justify-end border-t border-[#E2E8F0] pt-3">
            <button
              type="button"
              onClick={onCancel}
              className="kiosk-focus rounded-[12px] border border-[#CBD5E1] px-4 py-2 text-[16px] font-bold text-[#334155] hover:bg-[#F8FAFC]"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
