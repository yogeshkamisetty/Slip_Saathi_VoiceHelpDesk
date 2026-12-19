import { useCallback, useEffect, useState } from "react";
import { getMyPermissionStatus } from "../../api";
import { subscribeLiveSync } from "../../data/liveSync";
import type { PermissionRequestRecord } from "../../data/types";
import { formatIndianCurrency } from "../../utils/format";
import { Icon } from "../../components/Icon";

export interface MyRequestsPanelProps {
  onUnlockAndFill: (req: PermissionRequestRecord) => void;
  onBack: () => void;
}

function formatCountdown(expiresAt?: string): string {
  if (!expiresAt) return "";
  const ms = Date.parse(expiresAt) - Date.now();
  if (ms <= 0) return "Expired";
  const hrs = Math.floor(ms / (1000 * 60 * 60));
  const mins = Math.floor((ms % (1000 * 60 * 60)) / (1000 * 60));
  return `${hrs}h ${mins}m left`;
}

export function MyRequestsPanel({ onUnlockAndFill, onBack }: MyRequestsPanelProps) {
  const [requests, setRequests] = useState<PermissionRequestRecord[]>([]);
  const [filterMobile, setFilterMobile] = useState("");
  const [loading, setLoading] = useState(false);
  const [syncToast, setSyncToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await getMyPermissionStatus(
        filterMobile.trim().length >= 6 ? { mobile: filterMobile.trim() } : undefined,
      );
      setRequests(list);
    } finally {
      setLoading(false);
    }
  }, [filterMobile]);

  useEffect(() => {
    void load();
  }, [load]);

  // Live 2-tab sync: immediately refresh when Staff approves/rejects in another tab
  useEffect(() => {
    return subscribeLiveSync((ev) => {
      if (ev.entity === "permission") {
        void load();
        if (ev.approved === true) {
          setSyncToast("Permission Approved — Tap to Continue Slip");
        } else if (ev.approved === false) {
          setSyncToast("Permission Request Updated — See Reason Below");
        } else {
          setSyncToast("Permission Status Updated");
        }
      }
    });
  }, [load]);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <div className="kiosk-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h2 className="text-[22px] font-black text-[#0A3678]">My Requests &amp; Unlocked Forms</h2>
          <p className="text-[14px] font-medium text-[#475569]">
            Track Tier 2 permissions on this device (Local Demo Mode).
          </p>
        </div>
        {syncToast && (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border-2 border-[#15803D] bg-[#F0FDF4] px-4 py-2.5 text-[14px] font-black text-[#15803D]"
        >
          <span>{syncToast}</span>
          <button
            type="button"
            onClick={() => setSyncToast(null)}
            className="rounded-[8px] border border-[#15803D]/40 bg-white px-2 py-0.5 text-[12px] font-bold"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="kiosk-focus flex min-h-11 items-center gap-1.5 rounded-[12px] border border-[#0A3678] bg-white px-3.5 text-[14px] font-bold text-[#0A3678]"
          >
            <Icon name="refresh" size={16} />
            <span>{loading ? "…" : "Refresh"}</span>
          </button>
          <button
            type="button"
            onClick={onBack}
            className="kiosk-focus-on-primary min-h-11 rounded-[12px] bg-[#0A3678] px-4 text-[14px] font-bold text-white"
          >
            ← Back
          </button>
        </div>
      </div>

      {syncToast && (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border-2 border-[#15803D] bg-[#F0FDF4] px-4 py-2.5 text-[14px] font-black text-[#15803D]"
        >
          <span>{syncToast}</span>
          <button
            type="button"
            onClick={() => setSyncToast(null)}
            className="rounded-[8px] border border-[#15803D]/40 bg-white px-2 py-0.5 text-[12px] font-bold"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="flex gap-2">
        <input
          type="text"
          value={filterMobile}
          onChange={(e) => setFilterMobile(e.target.value.replace(/\D/g, "").slice(0, 10))}
          placeholder="Optional: filter by 10-digit mobile"
          className="kiosk-focus min-h-11 flex-1 rounded-[12px] border border-[#CBD5E1] bg-white px-3 text-[15px] font-semibold tabular-nums"
        />
      </div>

      {requests.length === 0 ? (
        <div className="kiosk-card p-6 text-center text-[15px] font-semibold text-[#475569]">
          No Tier 2 permission requests yet on this device.
        </div>
      ) : (
        <div className="space-y-3">
          {requests.map((r) => {
            const approved = r.status === "PERMISSION_APPROVED";
            const rejected = r.status === "PERMISSION_REJECTED";
            return (
              <div
                key={r.id}
                className={`kiosk-card space-y-2.5 p-4 ${
                  approved ? "border-[#15803D]!" : rejected ? "border-[#B91C1C]!" : ""
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-[13px] font-bold text-[#475569]">{r.id}</span>
                    <h3 className="text-[18px] font-black uppercase text-[#0F172A]">
                      {r.formCode.replace("_", " ")}
                    </h3>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-[12px] font-black ${
                      approved
                        ? "bg-[#DCFCE7] text-[#15803D]"
                        : rejected
                          ? "bg-[#FEE2E2] text-[#B91C1C]"
                          : r.status === "FORM_FILLED"
                            ? "bg-[#EBF2FD] text-[#0A3678]"
                            : "bg-[#FEF3C7] text-[#92400E]"
                    }`}
                  >
                    {r.status}
                  </span>
                </div>

                <p className="text-[14px] font-semibold text-[#334155]">
                  {r.applicantName} • Branch {r.branchCode}
                  {r.requestedAmount ? ` • ${formatIndianCurrency(r.requestedAmount)}` : ""}
                  {r.maskedAccount ? ` • ${r.maskedAccount}` : ""}
                </p>

                {approved && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[#BBF7D0] bg-[#F0FDF4] p-3">
                    <div className="text-[13px] font-bold text-[#15803D]">
                      Code: <span className="font-mono">{r.approvalCode}</span> •{" "}
                      {formatCountdown(r.expiresAt)}
                    </div>
                    <button
                      type="button"
                      onClick={() => onUnlockAndFill(r)}
                      className="kiosk-focus-on-primary min-h-11 rounded-[12px] bg-[#15803D] px-4 py-2 text-[14px] font-bold text-white hover:bg-[#166534]"
                    >
                      Voice Fill Form →
                    </button>
                  </div>
                )}

                {rejected && r.decisionReason && (
                  <p className="rounded-[10px] bg-[#FEF2F2] p-2.5 text-[14px] font-bold text-[#B91C1C]">
                    Rejected reason: {r.decisionReason}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
