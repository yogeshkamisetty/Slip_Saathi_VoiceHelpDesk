import { useCallback, useEffect, useState } from "react";
import { ApiHttpError, getDemoSms, type SmsNotificationView } from "../api";
import { Icon } from "./Icon";

/**
 * Formats Demo SMS inbox errors, highlighting staff-login requirements on 401/403.
 */
export function formatDemoSmsError(err: unknown): string {
  if (err instanceof ApiHttpError) {
    if (err.status === 401 || err.status === 403) {
      return "Staff login required to view simulated SMS messages. Please log in to the Staff Portal in this browser first.";
    }
    if (err.status === 404) {
      return err.serverMessage || "Simulated SMS inbox is disabled.";
    }
  }
  return err instanceof Error && err.message
    ? err.message
    : "Unable to load simulated SMS messages.";
}

export interface DemoSmsDrawerProps {
  open: boolean;
  initialMobile?: string;
  onClose: () => void;
}

export function DemoSmsDrawer({ open, initialMobile, onClose }: DemoSmsDrawerProps) {
  const [mobile, setMobile] = useState(initialMobile || "");
  const [messages, setMessages] = useState<SmsNotificationView[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (initialMobile) setMobile(initialMobile);
  }, [initialMobile]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const list = await getDemoSms(mobile.trim() || undefined);
      setMessages(list);
    } catch (err) {
      setMessages([]);
      setErrorMessage(formatDemoSmsError(err));
    } finally {
      setLoading(false);
    }
  }, [mobile]);

  useEffect(() => {
    if (open) {
      void refresh();
    }
  }, [open, refresh]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex justify-end bg-slate-950/50 backdrop-blur-xs">
      <aside
        aria-label="Simulated Mobile SMS Inbox"
        className="flex h-full w-full max-w-md flex-col border-l-4 border-[#0A3678] bg-[#FBF8F1] p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#DCE4EE] pb-3.5">
          <div>
            <h2 className="text-[21px] font-black text-[#0A3678]">Simulated Mobile SMS Inbox</h2>
            <p className="text-[14px] font-semibold text-[#475569]">
              Staff-only simulated gateway for OTP &amp; Account Verified alerts
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="kiosk-focus rounded-[12px] border border-[#CBD5E1] bg-white p-2 text-[#111827] hover:border-[#0A3678]"
            aria-label="Close SMS Inbox"
          >
            <Icon name="close" size={22} />
          </button>
        </div>

        <div className="mt-3.5 flex gap-2">
          <input
            type="text"
            value={mobile}
            onChange={(e) => setMobile(e.target.value.replace(/\D/g, "").slice(0, 10))}
            placeholder="Filter mobile (or leave blank for all)"
            className="kiosk-focus min-h-11 flex-1 rounded-[12px] border border-[#CBD5E1] bg-white px-3 text-[15px] font-semibold tabular-nums"
          />
          <button
            type="button"
            onClick={() => void refresh()}
            className="kiosk-focus-on-primary flex min-h-11 items-center gap-1.5 rounded-[12px] bg-[#0A3678] px-4 py-2 text-[15px] font-bold text-white hover:bg-[#08295C]"
          >
            <Icon name="refresh" size={16} />
            <span>{loading ? "…" : "Refresh"}</span>
          </button>
        </div>

        <div className="mt-4 flex-1 space-y-3 overflow-y-auto pr-1">
          {errorMessage ? (
            <div
              role="alert"
              className="rounded-[14px] border-2 border-[#F59E0B] bg-[#FEF3C7] p-4 text-[15px] font-semibold text-[#92400E]"
            >
              {errorMessage}
            </div>
          ) : messages.length === 0 ? (
            <p className="rounded-[14px] border border-[#DCE4EE] bg-white p-5 text-center text-[15px] font-medium text-[#475569]">
              No simulated SMS messages dispatched yet.
            </p>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className="rounded-[14px] border border-[#DCE4EE] bg-white p-3.5 shadow-2xs"
              >
                <div className="flex items-center justify-between gap-2 text-[12px] font-bold">
                  <span
                    className={`rounded-full px-2.5 py-0.5 ${
                      m.category === "OTP"
                        ? "bg-[#FEF3C7] text-[#92400E]"
                        : m.category === "KYC_VERIFIED"
                          ? "bg-[#F0FDF4] text-[#15803D]"
                          : "bg-[#EBF2FD] text-[#0A3678]"
                    }`}
                  >
                    {m.category}
                  </span>
                  <span className="tabular-nums text-[#475569]">To: {m.maskedMobile}</span>
                </div>
                <p className="mt-2 break-words text-[15px] font-semibold text-[#0F172A]">
                  {m.message}
                </p>
                <p className="mt-1.5 text-[12px] tabular-nums text-[#64748B]">
                  {m.deliveryStatus} • {new Date(m.createdAt).toLocaleTimeString()}
                </p>
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
