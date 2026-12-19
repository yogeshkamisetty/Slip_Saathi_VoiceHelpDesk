import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiHttpError,
  approveTicket,
  cancelTicket,
  decidePermissionRequest,
  getAuditLogs,
  getFdRecords,
  getLedgerEntries,
  getMetrics,
  getTickets,
  listAdminStaff,
  listPermissionsForStaff,
  listStaffAccounts,
  logoutStaff,
  lookupTicketByTokenOrQr,
  serveTicket,
  verifyKycAccount,
  type AccountApplicationView,
  type AuditLogView,
  type FdRecord,
  type LedgerEntryView,
  type MetricsSummaryResponse,
  type PermissionRequestRecord,
  type StaffUserView,
} from "../../api";
import { BrandLogo } from "../../components/BrandLogo";
import { Icon } from "../../components/Icon";
import { subscribeLiveSync } from "../../data/liveSync";
import { getLocalDataVersion } from "../../data/localDb";
import { getPrivacySafetyBlockCount } from "../../data/safetyMetrics";
import { isLocalMode } from "../../api";
import { AdminAuditTab, AdminStaffTab } from "../admin/AdminTabs";
import type { StaffSession, Ticket } from "../../types";
import { formatIndianCurrency } from "../../utils/format";

export interface StaffPortalViewProps {
  session: StaffSession;
  demoSmsMode?: boolean;
  onLogout: () => void;
  onBackToKiosk: () => void;
  onOpenSmsInbox: () => void;
}

type PortalTab = "queue" | "permissions" | "kyc" | "ledger" | "fds" | "staffMgmt" | "audit";
type QueueFilter = "ALL" | "PENDING_APPROVAL" | "WAITING" | "APPROVED" | "SERVED" | "CANCELLED" | "EXPIRED";

export function StaffPortalView({
  session,
  demoSmsMode = true,
  onLogout,
  onBackToKiosk,
  onOpenSmsInbox,
}: StaffPortalViewProps) {
  const isAdmin = session.role === "ADMIN";
  const isManagerOrSub = session.role === "ADMIN" || session.role === "SUB_MANAGER";

  const [tab, setTab] = useState<PortalTab>("queue");
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [permissions, setPermissions] = useState<PermissionRequestRecord[]>([]);
  const [accounts, setAccounts] = useState<AccountApplicationView[]>([]);
  const [ledger, setLedger] = useState<LedgerEntryView[]>([]);
  const [fdRecords, setFdRecords] = useState<FdRecord[]>([]);
  const [staffList, setStaffList] = useState<StaffUserView[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogView[]>([]);
  const [stats, setStats] = useState<MetricsSummaryResponse>({
    slipsToday: 0,
    avgSeconds: 0,
    retries: 0,
    staffCalls: 0,
    byLang: { en: 0, hi: 0, te: 0, ta: 0 },
  });

  const [syncError, setSyncError] = useState<string | undefined>();
  const [actionError, setActionError] = useState<string | undefined>();
  const [actionSuccess, setActionSuccess] = useState<string | undefined>();
  const [refreshing, setRefreshing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>("");

  const [queueFilter, setQueueFilter] = useState<QueueFilter>("ALL");
  const [queueSearch, setQueueSearch] = useState("");
  const [qrInput, setQrInput] = useState("");
  const [qrLookupResult, setQrLookupResult] = useState<Ticket | null | "not-found">(null);

  const [rejectDraftId, setRejectDraftId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [auditSearch, setAuditSearch] = useState("");
  const [kycPendingOnly, setKycPendingOnly] = useState(false);

  const lastSyncedVersionRef = useRef<number>(-1);
  const inFlightRef = useRef<boolean>(false);

  const refreshData = useCallback(
    async (options?: { force?: boolean }) => {
      if (inFlightRef.current) return;
      const force = options?.force ?? false;
      const currentVersion = getLocalDataVersion();
      if (!force && isLocalMode() && lastSyncedVersionRef.current === currentVersion) {
        return;
      }

      inFlightRef.current = true;
      setRefreshing(true);
      try {
        const [tRes, mRes, accRes, permRes, fdRes] = await Promise.all([
          getTickets(),
          getMetrics(),
          listStaffAccounts(),
          listPermissionsForStaff({ status: "ALL", page: 0, size: 50 }),
          getFdRecords(0, 50),
        ]);
        setTickets(tRes.tickets);
        setStats(mRes);
        setAccounts(accRes);
        setPermissions(permRes.items);
        setFdRecords(fdRes.items);

        if (isManagerOrSub) {
          setLedger(await getLedgerEntries());
        }
        if (isAdmin) {
          const [stList, audits] = await Promise.all([listAdminStaff(), getAuditLogs()]);
          setStaffList(stList);
          setAuditLogs(audits);
        }
        lastSyncedVersionRef.current = getLocalDataVersion();
        setSyncError(undefined);
        setLastSyncedAt(new Date().toLocaleTimeString());
      } catch (err) {
        if (err instanceof ApiHttpError && err.status === 401) {
          onLogout();
          return;
        }
        // Surface sync errors cleanly instead of silently ignoring failures
        setSyncError(
          err instanceof Error ? err.message : "Unable to refresh staff portal data.",
        );
      } finally {
        inFlightRef.current = false;
        setRefreshing(false);
      }
    },
    [isAdmin, isManagerOrSub, onLogout],
  );

  useEffect(() => {
    void refreshData({ force: true });
    const id = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void refreshData();
    }, 4_000);
    const onVisibilityChange = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        void refreshData();
      }
    };
    const unsubscribeSync = subscribeLiveSync(() => {
      void refreshData({ force: true });
    });
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      unsubscribeSync();
    };
  }, [refreshData]);

  const pendingPermissions = useMemo(
    () => permissions.filter((p) => p.status === "PERMISSION_PENDING"),
    [permissions],
  );
  const pendingAccounts = useMemo(
    () => accounts.filter((a) => a.status === "PENDING_VERIFICATION"),
    [accounts],
  );
  const displayedAccounts = useMemo(
    () => (kycPendingOnly ? pendingAccounts : accounts),
    [kycPendingOnly, pendingAccounts, accounts],
  );

  const filteredTickets = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    return tickets.filter((t) => {
      if (queueFilter !== "ALL" && t.status.toUpperCase() !== queueFilter) return false;
      if (!q) return true;
      return (
        t.token.toLowerCase().includes(q) ||
        (t.name ?? "").toLowerCase().includes(q) ||
        (t.branchCode ?? "").toLowerCase().includes(q) ||
        t.type.toLowerCase().includes(q)
      );
    });
  }, [tickets, queueFilter, queueSearch]);

  const handleAction = async (fn: () => Promise<void>, successMsg: string) => {
    setActionError(undefined);
    setActionSuccess(undefined);
    try {
      await fn();
      setActionSuccess(successMsg);
      await refreshData({ force: true });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Action failed.");
    }
  };

  return (
    <main className="min-h-screen px-4 py-5 text-[#111827] md:p-8">
      <div className="mx-auto max-w-[1280px] space-y-5">
        <header className="kiosk-card flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex items-center gap-3.5">
            <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-[16px] bg-[#0A3678] text-white">
              <BrandLogo size={30} tone="light" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#0A3678] px-2.5 py-0.5 text-[11px] font-black text-white">
                  {session.role}
                </span>
                <span className="rounded-full border border-[#F59E0B] bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-bold text-[#92400E]">
                  {session.zoneCode}
                </span>
                <span className="rounded-full bg-[#EBF2FD] px-2.5 py-0.5 text-[11px] font-bold text-[#0A3678]">
                  Local Demo Mode
                </span>
                {lastSyncedAt && (
                  <span className="text-[11px] font-semibold tabular-nums text-[#64748B]">
                    Synced {lastSyncedAt}
                  </span>
                )}
              </div>
              <h1 className="mt-1 text-[20px] font-black text-[#0F172A] md:text-[26px]">
                {session.fullName}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void refreshData({ force: true })}
              className="kiosk-focus flex items-center gap-1.5 rounded-[10px] border border-[#CBD5E1] bg-white px-3 py-2 text-[13px] font-bold text-[#334155]"
            >
              <Icon name="refresh" size={15} />
              <span>{refreshing ? "Syncing…" : "Refresh"}</span>
            </button>
            {demoSmsMode && (
              <button
                type="button"
                onClick={onOpenSmsInbox}
                className="kiosk-focus rounded-[10px] border-2 border-[#F59E0B] bg-[#FEF3C7] px-3 py-2 text-[13px] font-bold text-[#92400E]"
              >
                Local Demo SMS Log
              </button>
            )}
            <button
              type="button"
              onClick={onBackToKiosk}
              className="kiosk-focus rounded-[10px] border-2 border-[#0A3678] bg-white px-3 py-2 text-[13px] font-bold text-[#0A3678]"
            >
              Customer App
            </button>
            <button
              type="button"
              onClick={() => void logoutStaff().finally(onLogout)}
              className="kiosk-focus flex items-center gap-1 rounded-[10px] border-2 border-[#B91C1C] bg-white px-3 py-2 text-[13px] font-bold text-[#B91C1C]"
            >
              <Icon name="logout" size={15} />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <div className="kiosk-card p-3.5">
            <p className="text-[12px] font-bold text-[#475569]">Slips Today</p>
            <p className="text-[26px] font-black tabular-nums text-[#0A3678]">{stats.slipsToday}</p>
          </div>
          <div className="kiosk-card p-3.5">
            <p className="text-[12px] font-bold text-[#475569]">Pending Permissions</p>
            <p className="text-[26px] font-black tabular-nums text-[#D97706]">
              {pendingPermissions.length}
            </p>
          </div>
          <div className="kiosk-card p-3.5">
            <p className="text-[12px] font-bold text-[#475569]">Pending KYC</p>
            <p className="text-[26px] font-black tabular-nums text-[#B45309]">
              {pendingAccounts.length}
            </p>
          </div>
          <div className="kiosk-card p-3.5">
            <p className="text-[12px] font-bold text-[#475569]">Tickets</p>
            <p className="text-[26px] font-black tabular-nums text-[#0A3678]">{tickets.length}</p>
          </div>
          <div className="kiosk-card p-3.5">
            <p className="text-[12px] font-bold text-[#475569]">Active FDs</p>
            <p className="text-[26px] font-black tabular-nums text-[#15803D]">{fdRecords.length}</p>
          </div>
        </section>

        <section
          aria-label="Live Session Metrics (Local Demo)"
          className="rounded-[16px] border-2 border-[#0A3678]/25 bg-[#EBF2FD]/65 p-3.5"
        >
          <p className="mb-2 text-[12px] font-black uppercase tracking-wide text-[#0A3678]">
            Live Session Metrics (Local Demo)
          </p>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-[12px] border border-[#DCE4EE] bg-white px-3 py-2">
              <p className="text-[11px] font-bold text-[#475569]">Slips / Tickets Created</p>
              <p className="text-[22px] font-black tabular-nums text-[#0A3678]">{tickets.length}</p>
            </div>
            <div className="rounded-[12px] border border-[#DCE4EE] bg-white px-3 py-2">
              <p className="text-[11px] font-bold text-[#475569]">Tier 2 Approval Escalations</p>
              <p className="text-[22px] font-black tabular-nums text-[#D97706]">{permissions.length}</p>
            </div>
            <div className="rounded-[12px] border border-[#DCE4EE] bg-white px-3 py-2">
              <p className="text-[11px] font-bold text-[#475569]">Privacy / OTP Safety Blocks</p>
              <p className="text-[22px] font-black tabular-nums text-[#B91C1C]">
                {getPrivacySafetyBlockCount()}
              </p>
            </div>
            <div className="rounded-[12px] border border-[#DCE4EE] bg-white px-3 py-2">
              <p className="text-[11px] font-bold text-[#475569]">Raw Account/ID Digits in QR</p>
              <p className="text-[22px] font-black tabular-nums text-[#15803D]">0</p>
            </div>
          </div>
        </section>

        <nav aria-label="Portal sections" className="flex flex-wrap gap-2 border-b border-[#DCE4EE] pb-3">
          {(
            [
              ["queue", `Counter Queue (${tickets.length})`],
              ["permissions", `Permissions (${pendingPermissions.length} Pending)`],
              ["kyc", `KYC (${pendingAccounts.length} Pending)`],
              ...(isManagerOrSub ? ([["ledger", "Double-Entry Ledger"]] as const) : []),
              ["fds", `FD Records (${fdRecords.length})`],
              ...(isAdmin
                ? ([
                    ["staffMgmt", "Staff & Security"],
                    ["audit", "Audit Logs"],
                  ] as const)
                : []),
            ] as [PortalTab, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`kiosk-focus rounded-[10px] px-3.5 py-2 text-[13px] font-bold ${
                tab === key
                  ? "bg-[#0A3678] text-white"
                  : "border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#EBF2FD]"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {syncError && (
          <div role="alert" className="rounded-[12px] border-2 border-[#B91C1C] bg-[#FEF2F2] p-3 text-[14px] font-bold text-[#B91C1C]">
            Sync error: {syncError}
          </div>
        )}
        {actionError && (
          <div role="alert" className="rounded-[12px] border-2 border-[#B91C1C] bg-[#FEF2F2] p-3 text-[14px] font-bold text-[#B91C1C]">
            {actionError}
          </div>
        )}
        {actionSuccess && (
          <div role="status" className="rounded-[12px] border-2 border-[#15803D] bg-[#F0FDF4] p-3 text-[14px] font-bold text-[#15803D]">
            {actionSuccess}
          </div>
        )}

        {/* TAB 1: QUEUE + QR/TOKEN LOOKUP */}
        {tab === "queue" && (
          <div className="space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!qrInput.trim()) return;
                void lookupTicketByTokenOrQr(qrInput.trim())
                  .then((hit) => setQrLookupResult(hit ?? "not-found"))
                  .catch((err: Error) => setActionError(err.message));
              }}
              className="kiosk-card flex flex-wrap items-center gap-2.5 p-3.5"
            >
              <input
                type="text"
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                placeholder="Verify QR / Token (e.g. A-001 or SLIPSAATHI:T:A-001)"
                className="kiosk-focus min-h-10 flex-1 rounded-[10px] border border-[#CBD5E1] px-3 text-[14px] font-semibold"
              />
              <button
                type="submit"
                className="min-h-10 rounded-[10px] bg-[#0A3678] px-4 text-[13px] font-bold text-white"
              >
                Lookup QR / Token
              </button>
              {qrLookupResult && (
                <span className="text-[13px] font-bold text-[#0A3678]">
                  {qrLookupResult === "not-found"
                    ? "No matching ticket in your branch."
                    : `Found ${qrLookupResult.token}: ${qrLookupResult.name} • ${qrLookupResult.status}`}
                </span>
              )}
            </form>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    "ALL",
                    "PENDING_APPROVAL",
                    "WAITING",
                    "APPROVED",
                    "SERVED",
                    "CANCELLED",
                    "EXPIRED",
                  ] as const
                ).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setQueueFilter(st)}
                    className={`rounded-full border px-3 py-1 text-[12px] font-bold ${
                      queueFilter === st
                        ? "border-[#0A3678] bg-[#0A3678] text-white"
                        : "border-[#CBD5E1] bg-white text-[#334155]"
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={queueSearch}
                onChange={(e) => setQueueSearch(e.target.value)}
                placeholder="Search queue…"
                className="kiosk-focus min-h-9 w-full rounded-[10px] border border-[#CBD5E1] bg-white px-3 text-[13px] sm:w-56"
              />
            </div>

            <section className="kiosk-card overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead className="border-b border-[#DCE4EE] bg-[#EBF2FD] text-[#0A3678]">
                  <tr>
                    <th className="px-3 py-2.5 font-bold">Token</th>
                    <th className="px-3 py-2.5 font-bold">Branch &amp; Type</th>
                    <th className="px-3 py-2.5 font-bold">Customer &amp; A/C</th>
                    <th className="px-3 py-2.5 font-bold">Amount</th>
                    <th className="px-3 py-2.5 font-bold">Status / Audit</th>
                    <th className="px-3 py-2.5 font-bold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {filteredTickets.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-[#475569]">
                        No tickets match this filter.
                      </td>
                    </tr>
                  ) : (
                    filteredTickets.map((t) => (
                      <tr key={t.id} className="hover:bg-[#F8FAFC]">
                        <td className="px-3 py-2.5 font-black tabular-nums text-[#0A3678]">
                          {t.token}
                          <span className="ml-1.5 rounded-full bg-[#E0F2FE] px-1.5 py-0.5 text-[10px] font-black text-[#0369A1]">
                            {t.priority || "STANDARD"}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-bold uppercase">
                          {t.branchCode} • {t.type}
                          {t.otpVerified && (
                            <span className="ml-1 rounded bg-[#DCFCE7] px-1 text-[10px] text-[#15803D]">
                              OTP ✓
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <p className="font-bold">{t.name || "—"}</p>
                          <p className="text-[11px] tabular-nums text-[#475569]">
                            {t.maskedAccount || "—"}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 font-bold tabular-nums">
                          {t.amount !== undefined ? formatIndianCurrency(t.amount) : "—"}
                        </td>
                        <td className="px-3 py-2.5">
                          <p className="font-bold">{t.status}</p>
                          {t.approvedBy && (
                            <p className="text-[11px] text-[#475569]">Approved: {t.approvedBy}</p>
                          )}
                          {t.servedBy && (
                            <p className="text-[11px] text-[#15803D]">Served: {t.servedBy}</p>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-wrap gap-1.5">
                            {t.status === "PENDING_APPROVAL" && isManagerOrSub && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleAction(
                                      () => approveTicket(t.id, true, "Approved"),
                                      `Approved ${t.token}`,
                                    )
                                  }
                                  className="rounded-[8px] bg-[#15803D] px-2.5 py-1 text-[12px] font-bold text-white"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleAction(
                                      () => approveTicket(t.id, false, "Declined"),
                                      `Rejected ${t.token}`,
                                    )
                                  }
                                  className="rounded-[8px] border border-[#B91C1C] px-2.5 py-1 text-[12px] font-bold text-[#B91C1C]"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                            {(t.status === "WAITING" || t.status === "APPROVED") && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleAction(
                                      () => serveTicket(t.id),
                                      `Settled & served ${t.token}`,
                                    )
                                  }
                                  className="rounded-[8px] bg-[#0A3678] px-2.5 py-1 text-[12px] font-bold text-white"
                                >
                                  Settle &amp; Serve
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleAction(
                                      () => cancelTicket(t.id, "Cancelled at counter"),
                                      `Cancelled ${t.token}`,
                                    )
                                  }
                                  className="rounded-[8px] border border-[#CBD5E1] px-2 py-1 text-[12px] font-bold text-[#475569]"
                                >
                                  Cancel
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </section>
          </div>
        )}

        {/* TAB 2: TWO-TIER PERMISSION REQUESTS */}
        {tab === "permissions" && (
          <div className="space-y-3">
            {rejectDraftId && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleAction(
                    () => decidePermissionRequest(rejectDraftId, false, rejectReason).then(() => {}),
                    `Rejected request ${rejectDraftId}`,
                  ).then(() => {
                    setRejectDraftId(null);
                    setRejectReason("");
                  });
                }}
                className="kiosk-card flex flex-wrap items-center gap-2 border-[#B91C1C]! p-3.5"
              >
                <input
                  type="text"
                  required
                  minLength={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Mandatory rejection reason…"
                  className="kiosk-focus min-h-10 flex-1 rounded-[10px] border border-[#CBD5E1] px-3 text-[14px]"
                />
                <button type="submit" className="rounded-[10px] bg-[#B91C1C] px-4 py-2 text-[13px] font-bold text-white">
                  Confirm Reject
                </button>
                <button
                  type="button"
                  onClick={() => setRejectDraftId(null)}
                  className="rounded-[10px] border border-[#CBD5E1] px-3 py-2 text-[13px] font-bold"
                >
                  Cancel
                </button>
              </form>
            )}

            <section className="kiosk-card overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead className="border-b border-[#DCE4EE] bg-[#EBF2FD] text-[#0A3678]">
                  <tr>
                    <th className="px-3 py-2.5 font-bold">Request ID</th>
                    <th className="px-3 py-2.5 font-bold">Form &amp; Branch</th>
                    <th className="px-3 py-2.5 font-bold">Applicant</th>
                    <th className="px-3 py-2.5 font-bold">Amount / Note</th>
                    <th className="px-3 py-2.5 font-bold">Status</th>
                    <th className="px-3 py-2.5 font-bold">Decision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {permissions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-[#475569]">
                        No Tier 2 permission requests yet.
                      </td>
                    </tr>
                  ) : (
                    permissions.map((p) => (
                      <tr key={p.id} className={p.status === "PERMISSION_PENDING" ? "bg-[#FFFBEB]" : ""}>
                        <td className="px-3 py-2.5 font-mono font-bold text-[#0A3678]">{p.id}</td>
                        <td className="px-3 py-2.5 font-bold uppercase">
                          {p.formCode.replace("_", " ")} ({p.branchCode})
                        </td>
                        <td className="px-3 py-2.5">
                          <p className="font-bold">{p.applicantName}</p>
                          <p className="text-[11px] text-[#475569]">{p.maskedMobile || p.maskedAccount || "—"}</p>
                        </td>
                        <td className="px-3 py-2.5">
                          {p.requestedAmount ? formatIndianCurrency(p.requestedAmount) : "—"}
                          {p.purposeNote && <p className="text-[11px] text-[#475569]">{p.purposeNote}</p>}
                        </td>
                        <td className="px-3 py-2.5 font-bold">{p.status}</td>
                        <td className="px-3 py-2.5">
                          {p.status === "PERMISSION_PENDING" ? (
                            isManagerOrSub ? (
                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleAction(
                                      () =>
                                        decidePermissionRequest(
                                          p.id,
                                          true,
                                          "Approved by branch authority",
                                        ).then(() => {}),
                                      `Approved ${p.id} — form unlocked for 48h`,
                                    )
                                  }
                                  className="rounded-[8px] bg-[#15803D] px-3 py-1 text-[12px] font-bold text-white"
                                >
                                  Approve (Unlock)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRejectDraftId(p.id);
                                    setRejectReason("");
                                  }}
                                  className="rounded-[8px] border border-[#B91C1C] px-2.5 py-1 text-[12px] font-bold text-[#B91C1C]"
                                >
                                  Reject
                                </button>
                              </div>
                            ) : (
                              <span className="text-[12px] font-bold text-[#92400E]">Manager Only</span>
                            )
                          ) : (
                            <span className="text-[12px] text-[#475569]">
                              {p.decidedBy || "—"} {p.decisionReason ? `• ${p.decisionReason}` : ""}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </section>
          </div>
        )}

        {/* TAB 3: KYC ACCOUNTS */}
        {tab === "kyc" && (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setKycPendingOnly((p) => !p)}
              className={`rounded-full border px-3.5 py-1 text-[13px] font-bold ${
                kycPendingOnly
                  ? "border-[#D97706] bg-[#FEF3C7] text-[#92400E]"
                  : "border-[#CBD5E1] bg-white text-[#334155]"
              }`}
            >
              {kycPendingOnly ? `Pending Only (${pendingAccounts.length})` : "Show Pending Only"}
            </button>
            <section className="kiosk-card overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead className="border-b border-[#DCE4EE] bg-[#EBF2FD] text-[#0A3678]">
                  <tr>
                    <th className="px-3 py-2.5 font-bold">Branch</th>
                    <th className="px-3 py-2.5 font-bold">Applicant &amp; KYC</th>
                    <th className="px-3 py-2.5 font-bold">Account / Mobile</th>
                    <th className="px-3 py-2.5 font-bold">Balance</th>
                    <th className="px-3 py-2.5 font-bold">Status</th>
                    <th className="px-3 py-2.5 font-bold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {displayedAccounts.map((a) => (
                    <tr key={a.id} className={a.status === "PENDING_VERIFICATION" ? "bg-[#FFFBEB]" : ""}>
                      <td className="px-3 py-2.5 font-bold">{a.bankCode}</td>
                      <td className="px-3 py-2.5">
                        <p className="font-bold">{a.holderName}</p>
                        <p className="text-[11px] text-[#475569]">
                          {a.kycIdType}: ****{a.kycIdLast4} • {a.accountType}
                        </p>
                      </td>
                      <td className="px-3 py-2.5 tabular-nums">
                        <p className="font-semibold">{a.maskedAccount}</p>
                        <p className="text-[11px] text-[#475569]">{a.maskedMobile}</p>
                      </td>
                      <td className="px-3 py-2.5 font-bold tabular-nums">{formatIndianCurrency(a.balance)}</td>
                      <td className="px-3 py-2.5 font-bold">{a.status}</td>
                      <td className="px-3 py-2.5">
                        {a.status === "PENDING_VERIFICATION" && isManagerOrSub ? (
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                void handleAction(
                                  () => verifyKycAccount(a.id, true, "Verified").then(() => {}),
                                  `Verified ${a.holderName}`,
                                )
                              }
                              className="rounded-[8px] bg-[#15803D] px-3 py-1 text-[12px] font-bold text-white"
                            >
                              Verify &amp; SMS
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleAction(
                                  () => verifyKycAccount(a.id, false, "Mismatch").then(() => {}),
                                  `Rejected ${a.holderName}`,
                                )
                              }
                              className="rounded-[8px] border border-[#B91C1C] px-2.5 py-1 text-[12px] font-bold text-[#B91C1C]"
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-[12px] text-[#475569]">By {a.verifiedBy || "—"}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        )}

        {/* TAB 4: DOUBLE-ENTRY LEDGER */}
        {tab === "ledger" && isManagerOrSub && (
          <section className="kiosk-card overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead className="border-b border-[#DCE4EE] bg-[#EBF2FD] text-[#0A3678]">
                <tr>
                  <th className="px-3 py-2.5 font-bold">Group / ID</th>
                  <th className="px-3 py-2.5 font-bold">Leg</th>
                  <th className="px-3 py-2.5 font-bold">Contra Account</th>
                  <th className="px-3 py-2.5 font-bold">Amount</th>
                  <th className="px-3 py-2.5 font-bold">Description</th>
                  <th className="px-3 py-2.5 font-bold">Actor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {ledger.map((l) => (
                  <tr key={l.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-3 py-2 font-mono text-[12px]">
                      {l.entryGroupId || `#${l.id}`}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-black ${
                          l.debitCredit === "CREDIT"
                            ? "bg-[#DCFCE7] text-[#15803D]"
                            : "bg-[#FEE2E2] text-[#B91C1C]"
                        }`}
                      >
                        {l.debitCredit || l.entryType}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-semibold">{l.contraAccount || "—"}</td>
                    <td className="px-3 py-2 font-bold tabular-nums">{formatIndianCurrency(l.amount)}</td>
                    <td className="px-3 py-2">{l.description}</td>
                    <td className="px-3 py-2 font-semibold">{l.performedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {/* TAB 5: FD RECORDS */}
        {tab === "fds" && (
          <section className="kiosk-card overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead className="border-b border-[#DCE4EE] bg-[#EBF2FD] text-[#0A3678]">
                <tr>
                  <th className="px-3 py-2.5 font-bold">FD ID</th>
                  <th className="px-3 py-2.5 font-bold">Holder &amp; A/C</th>
                  <th className="px-3 py-2.5 font-bold">Principal</th>
                  <th className="px-3 py-2.5 font-bold">Tenure &amp; Rate</th>
                  <th className="px-3 py-2.5 font-bold">Maturity</th>
                  <th className="px-3 py-2.5 font-bold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {fdRecords.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-[#475569]">
                      No Fixed Deposit records booked yet.
                    </td>
                  </tr>
                ) : (
                  fdRecords.map((fd) => (
                    <tr key={fd.id}>
                      <td className="px-3 py-2 font-mono font-bold text-[#0A3678]">{fd.id}</td>
                      <td className="px-3 py-2">
                        <p className="font-bold">{fd.holderName}</p>
                        <p className="text-[11px] tabular-nums">{fd.maskedAccount}</p>
                      </td>
                      <td className="px-3 py-2 font-bold tabular-nums">{formatIndianCurrency(fd.principal)}</td>
                      <td className="px-3 py-2">
                        {fd.tenureCode} @ {fd.interestRate}%
                      </td>
                      <td className="px-3 py-2 font-bold tabular-nums">
                        {formatIndianCurrency(fd.maturityAmount)} on {fd.maturityDate}
                      </td>
                      <td className="px-3 py-2 font-bold text-[#15803D]">{fd.status}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>
        )}

        {/* TAB 6 & 7: ADMIN */}
        {tab === "staffMgmt" && isAdmin && (
          <AdminStaffTab
            session={session}
            staffList={staffList}
            onRefresh={refreshData}
            onSuccess={(msg) => setActionSuccess(msg)}
            onError={(msg) => setActionError(msg)}
          />
        )}

        {tab === "audit" && isAdmin && (
          <AdminAuditTab
            auditLogs={auditLogs}
            auditSearch={auditSearch}
            onSearchChange={setAuditSearch}
          />
        )}
      </div>
    </main>
  );
}
