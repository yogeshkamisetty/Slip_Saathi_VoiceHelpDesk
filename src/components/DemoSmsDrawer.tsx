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
    <div className="fixed inset-0 z-[60] flex justify-end bg-black/40">
      <aside
        aria-label="Demo Mobile SMS Inbox"
        className="flex h-full w-full max-w-md flex-col border-l-4 border-[#0B3D91] bg-[#FFFBF5] p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b-2 border-[#E5E7EB] pb-3">
          <div>
            <h2 className="text-[22px] font-black text-[#0B3D91]">Demo Mobile SMS Inbox</h2>
            <p className="text-[14px] font-semibold text-[#4B5563]">
              Simulated gateway for OTP &amp; Account Verified alerts
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[12px] border border-[#CBD5E1] bg-white p-2 text-[#111827]"
            aria-label="Close SMS Inbox"
          >
            <Icon name="close" size={24} />
          </button>
        </div>

        <div className="mt-3 flex gap-2">
          <input
            type="text"
            value={mobile}
            onChange={(e) => setMobile(e.target.value.replace(/\D/g, "").slice(0, 10))}
            placeholder="Filter mobile (or leave blank for all)"
            className="min-h-11 flex-1 rounded-[12px] border border-[#94A3B8] bg-white px-3 text-[16px]"
          />
          <button
            type="button"
            onClick={() => void refresh()}
            className="rounded-[12px] bg-[#0B3D91] px-4 py-2 font-bold text-white"
          >
            {loading ? "…" : "Refresh"}
          </button>
        </div>

        <div className="mt-4 flex-1 space-y-3 overflow-y-auto pr-1">
          {errorMessage ? (
            <div
              role="alert"
              className="rounded-[14px] border-2 border-[#F59E0B] bg-[#FEF3C7] p-4 text-[16px] font-semibold text-[#92400E]"
            >
              {errorMessage}
            </div>
          ) : messages.length === 0 ? (
            <p className="rounded-[14px] border border-[#E5E7EB] bg-white p-4 text-center text-[16px] text-[#4B5563]">
              No SMS messages dispatched yet.
            </p>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className="rounded-[14px] border-2 border-[#E5E7EB] bg-white p-3.5 shadow-xs"
              >
                <div className="flex items-center justify-between text-[13px] font-bold">
                  <span className="rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-[#0B3D91]">
                    {m.category}
                  </span>
                  <span className="text-[#4B5563]">To: {m.maskedMobile}</span>
                </div>
                <p className="mt-2 break-words text-[16px] font-semibold text-[#111827]">
                  {m.message}
                </p>
                <p className="mt-1 text-[12px] text-[#6B7280]">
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
