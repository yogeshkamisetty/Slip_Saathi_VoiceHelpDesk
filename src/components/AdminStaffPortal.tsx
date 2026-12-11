import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ApiHttpError,
  approveTicket,
  createAdminStaff,
  getAuditLogs,
  getLedgerEntries,
  getMetrics,
  getTickets,
  listAdminStaff,
  listStaffAccounts,
  logoutStaff,
  serveTicket,
  toggleAdminStaff,
  verifyKycAccount,
  type AccountApplicationView,
  type AuditLogView,
  type LedgerEntryView,
  type MetricsSummaryResponse,
  type StaffUserView,
} from "../api";
import type { StaffSession, Ticket } from "../types";
import { formatIndianCurrency } from "../utils/format";
import { BrandLogo } from "./BrandLogo";
import { Icon } from "./Icon";

export interface AdminStaffPortalProps {
  session: StaffSession;
  demoSmsMode?: boolean;
  onLogout: () => void;
  onBackToKiosk: () => void;
  onOpenSmsInbox: () => void;
}

type PortalTab = "queue" | "kyc" | "ledger" | "staffMgmt" | "audit";
type QueueFilter = "ALL" | "PENDING_APPROVAL" | "WAITING" | "APPROVED" | "SERVED";
type LedgerFilter = "ALL" | "CREDIT" | "DEBIT" | "FD_LOCK";

export function AdminStaffPortal({
  session,
  demoSmsMode = true,
  onLogout,
  onBackToKiosk,
  onOpenSmsInbox,
}: AdminStaffPortalProps) {
  const isAdmin = session.role === "ADMIN";
  const isManagerOrSub = session.role === "ADMIN" || session.role === "SUB_MANAGER";

  const [tab, setTab] = useState<PortalTab>("queue");
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [accounts, setAccounts] = useState<AccountApplicationView[]>([]);
  const [ledger, setLedger] = useState<LedgerEntryView[]>([]);
  const [staffList, setStaffList] = useState<StaffUserView[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogView[]>([]);
  const [stats, setStats] = useState<MetricsSummaryResponse>({
    slipsToday: 0,
    avgSeconds: 0,
    retries: 0,
    staffCalls: 0,
    byLang: { en: 0, hi: 0, te: 0, ta: 0 },
  });
  const [actionError, setActionError] = useState<string | undefined>();
  const [actionSuccess, setActionSuccess] = useState<string | undefined>();
  const [refreshing, setRefreshing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>("");

  // Filters
  const [queueFilter, setQueueFilter] = useState<QueueFilter>("ALL");
  const [queueSearch, setQueueSearch] = useState("");
  const [kycPendingOnly, setKycPendingOnly] = useState(false);
  const [ledgerFilter, setLedgerFilter] = useState<LedgerFilter>("ALL");
  const [ledgerSearch, setLedgerSearch] = useState("");
  const [auditSearch, setAuditSearch] = useState("");

  // New staff form (ADMIN only)
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newFullName, setNewFullName] = useState("");
  const [newRole, setNewRole] = useState<"SUB_MANAGER" | "OFFICER">("OFFICER");
  const [newZone, setNewZone] = useState<"ALL" | "OFFICE_1" | "OFFICE_2">("OFFICE_1");

  const refreshData = useCallback(async () => {
    setRefreshing(true);
    try {
      const [tRes, mRes, accRes] = await Promise.all([
        getTickets(),
        getMetrics(),
        listStaffAccounts(),
      ]);
      setTickets(tRes.tickets);
      setStats(mRes);
      setAccounts(accRes);

      if (isManagerOrSub) {
        setLedger(await getLedgerEntries());
      }
      if (isAdmin) {
        const [stList, audits] = await Promise.all([listAdminStaff(), getAuditLogs()]);
        setStaffList(stList);
        setAuditLogs(audits);
      }
      setLastSyncedAt(new Date().toLocaleTimeString());
    } catch (err) {
      if (err instanceof ApiHttpError && err.status === 401) {
        onLogout();
      }
    } finally {
      setRefreshing(false);
    }
  }, [isAdmin, isManagerOrSub, onLogout]);

  useEffect(() => {
    void refreshData();
    const id = window.setInterval(() => void refreshData(), 4_000);
    return () => window.clearInterval(id);
  }, [refreshData]);

  const pendingAccounts = useMemo(
    () => accounts.filter((a) => a.status === "PENDING_VERIFICATION"),
    [accounts],
  );

  const filteredTickets = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    return tickets.filter((t) => {
      const statusUpper = t.status.toUpperCase();
      if (queueFilter !== "ALL" && statusUpper !== queueFilter) {
        return false;
      }
      if (!q) return true;
      return (
        t.token.toLowerCase().includes(q) ||
        (t.name ?? "").toLowerCase().includes(q) ||
        (t.branchCode ?? "").toLowerCase().includes(q) ||
        t.type.toLowerCase().includes(q)
      );
    });
  }, [tickets, queueFilter, queueSearch]);

  const displayedAccounts = useMemo(
    () => (kycPendingOnly ? pendingAccounts : accounts),
    [accounts, pendingAccounts, kycPendingOnly],
  );

  const filteredAudits = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (a) =>
        a.actorUsername.toLowerCase().includes(q) ||
        a.action.toLowerCase().includes(q) ||
        (a.details ?? "").toLowerCase().includes(q) ||
        a.targetType.toLowerCase().includes(q),
    );
  }, [auditLogs, auditSearch]);

  const filteredLedger = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return ledger.filter((entry) => {
      if (ledgerFilter !== "ALL" && entry.entryType !== ledgerFilter) {
        return false;
      }
      if (!q) return true;
      return (
        String(entry.accountId).includes(q) ||
        entry.entryType.toLowerCase().includes(q) ||
        (entry.description ?? "").toLowerCase().includes(q) ||
        (entry.performedBy ?? "").toLowerCase().includes(q)
      );
    });
  }, [ledger, ledgerFilter, ledgerSearch]);

  const totalLangHits =
    (stats.byLang.en ?? 0) +
    (stats.byLang.hi ?? 0) +
    (stats.byLang.te ?? 0) +
    (stats.byLang.ta ?? 0);

  const handleApproveTicket = (ticket: Ticket, approve: boolean) => {
    setActionError(undefined);
    setActionSuccess(undefined);
    void approveTicket(
      ticket.id,
      approve,
      approve ? "High-value approved" : "Declined at verification",
    )
      .then(() => {
        setActionSuccess(
          approve
            ? `Approved high-value token ${ticket.token}`
            : `Rejected token ${ticket.token}`,
        );
        return refreshData();
      })
      .catch((e: Error) => setActionError(e.message));
  };

  const handleServeTicket = (ticket: Ticket) => {
    setActionError(undefined);
    setActionSuccess(undefined);
    void serveTicket(ticket.id)
      .then(() => {
        setActionSuccess(`Settled & marked ${ticket.token} as SERVED`);
        return refreshData();
      })
      .catch((e: Error) => setActionError(e.message));
  };

  const handleVerifyKyc = (acc: AccountApplicationView, approve: boolean) => {
    setActionError(undefined);
    setActionSuccess(undefined);
    void verifyKycAccount(
      acc.id,
      approve,
      approve ? "Verified in portal" : "Document mismatch",
    )
      .then(() => {
        setActionSuccess(
          approve
            ? `Verified ${acc.holderName} & sent activation SMS`
            : `Rejected KYC for ${acc.holderName}`,
        );
        return refreshData();
      })
      .catch((e: Error) => setActionError(e.message));
  };

  const renderTicketAction = (t: Ticket) => {
    const statusUpper = t.status.toUpperCase();
    if (statusUpper === "SERVED") {
      return <span className="font-bold text-[#15803D]">Served ({t.handledBy})</span>;
    }
    if (statusUpper === "PENDING_APPROVAL") {
      return isManagerOrSub ? (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => handleApproveTicket(t, true)}
            className="kiosk-focus-on-primary rounded-[10px] bg-[#15803D] px-3 py-1.5 text-[14px] font-bold text-white hover:bg-[#166534]"
          >
            Approve High-Value
          </button>
          <button
            type="button"
            onClick={() => handleApproveTicket(t, false)}
            className="kiosk-focus rounded-[10px] border border-[#B91C1C] bg-white px-3 py-1.5 text-[14px] font-bold text-[#B91C1C] hover:bg-[#FEF2F2]"
          >
            Reject
          </button>
        </div>
      ) : (
        <span className="text-[14px] font-bold text-[#B45309]">
          Manager / Sub-Manager Approval Required
        </span>
      );
    }
    if (statusUpper === "REJECTED") {
      return <span className="font-bold text-[#B91C1C]">Rejected</span>;
    }
    return (
      <button
        type="button"
        onClick={() => handleServeTicket(t)}
        className="kiosk-focus-on-primary rounded-[10px] bg-[#0A3678] px-3 py-1.5 text-[13px] font-bold text-white transition-colors hover:bg-[#08295C]"
      >
        Settle &amp; Serve
      </button>
    );
  };

  return (
    <main className="min-h-screen px-4 py-5 text-[#111827] md:p-8">
      <div className="mx-auto max-w-[1280px] space-y-5">
        <header className="kiosk-card flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[16px] bg-[#0A3678] text-white shadow-xs">
              <BrandLogo size={32} tone="light" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#0A3678] px-3 py-0.5 text-[12px] font-black tracking-wide text-white">
                  {session.role}
                </span>
                <span className="rounded-full border border-[#F59E0B] bg-[#FEF3C7] px-3 py-0.5 text-[12px] font-bold text-[#92400E]">
                  Scope: {session.zoneCode}
                </span>
                {lastSyncedAt && (
                  <span className="text-[12px] font-semibold tabular-nums text-[#64748B]">
                    Synced {lastSyncedAt}
                  </span>
                )}
              </div>
              <h1 className="mt-1 text-[22px] font-black text-[#0F172A] md:text-[30px]">
                {session.fullName}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void refreshData()}
              className="kiosk-focus flex items-center gap-1.5 rounded-[12px] border border-[#CBD5E1] bg-white px-3.5 py-2 text-[14px] font-bold text-[#334155] hover:border-[#0A3678]"
            >
              <Icon name="refresh" size={16} />
              <span>{refreshing ? "Syncing…" : "Refresh"}</span>
            </button>
            {demoSmsMode && (
              <button
                type="button"
                onClick={onOpenSmsInbox}
                className="kiosk-focus rounded-[12px] border-2 border-[#F59E0B] bg-[#FEF3C7] px-3.5 py-2 text-[14px] font-bold text-[#92400E] hover:bg-[#FDE68A]"
              >
                Simulated SMS Log
              </button>
            )}
            <button
              type="button"
              onClick={onBackToKiosk}
              className="kiosk-focus rounded-[12px] border-2 border-[#0A3678] bg-white px-3.5 py-2 text-[14px] font-bold text-[#0A3678] hover:bg-[#EBF2FD]"
            >
              Customer Kiosk
            </button>
            <button
              type="button"
              onClick={() => {
                void logoutStaff().finally(onLogout);
              }}
              className="kiosk-focus flex items-center gap-1.5 rounded-[12px] border-2 border-[#B91C1C] bg-white px-3.5 py-2 text-[14px] font-bold text-[#B91C1C] hover:bg-[#FEF2F2]"
            >
              <Icon name="logout" size={16} />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        {/* Stats row */}
        <section className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
          <div className="kiosk-card p-4">
            <p className="text-[14px] font-semibold text-[#475569]">Slips Today</p>
            <p className="mt-1 text-[30px] font-black tabular-nums text-[#0A3678]">
              {stats.slipsToday}
            </p>
            {totalLangHits > 0 && (
              <div className="mt-2 space-y-1.5">
                <div
                  className="flex h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]"
                  aria-label="Language distribution"
                >
                  {(
                    [
                      { key: "te", count: stats.byLang.te ?? 0, color: "bg-[#0A3678]" },
                      { key: "hi", count: stats.byLang.hi ?? 0, color: "bg-[#D97706]" },
                      { key: "en", count: stats.byLang.en ?? 0, color: "bg-[#0F766E]" },
                      { key: "ta", count: stats.byLang.ta ?? 0, color: "bg-[#64748B]" },
                    ] as const
                  ).map((seg) =>
                    seg.count > 0 ? (
                      <div
                        key={seg.key}
                        className={seg.color}
                        style={{ width: `${Math.round((seg.count / totalLangHits) * 100)}%` }}
                        title={`${seg.key.toUpperCase()}: ${seg.count}`}
                      />
                    ) : null,
                  )}
                </div>
                <p className="text-[12px] font-semibold tabular-nums text-[#64748B]">
                  TE {stats.byLang.te ?? 0} • HI {stats.byLang.hi ?? 0} • EN {stats.byLang.en ?? 0}
                  {(stats.byLang.ta ?? 0) > 0 ? ` • TA ${stats.byLang.ta}` : ""}
                </p>
              </div>
            )}
          </div>
          <div className="kiosk-card p-4">
            <p className="text-[14px] font-semibold text-[#475569]">Pending KYC Verifications</p>
            <p className="mt-1 text-[30px] font-black tabular-nums text-[#B45309]">
              {pendingAccounts.length}
            </p>
          </div>
          <div className="kiosk-card p-4">
            <p className="text-[14px] font-semibold text-[#475569]">Active Tickets</p>
            <p className="mt-1 text-[30px] font-black tabular-nums text-[#0A3678]">
              {tickets.length}
            </p>
          </div>
          <div className="kiosk-card p-4">
            <p className="text-[14px] font-semibold text-[#475569]">Staff Calls</p>
            <p className="mt-1 text-[30px] font-black tabular-nums text-[#0A3678]">
              {stats.staffCalls}
            </p>
          </div>
        </section>

        {/* Role-scoped Navigation Tabs */}
        <nav
          aria-label="Portal sections"
          className="flex flex-wrap gap-2 border-b border-[#DCE4EE] pb-3"
        >
          <button
            type="button"
            onClick={() => setTab("queue")}
            className={`kiosk-focus rounded-[12px] px-4 py-2 text-[15px] font-bold transition-colors ${
              tab === "queue"
                ? "bg-[#0A3678] text-white"
                : "border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#EBF2FD]"
            }`}
          >
            Counter Queue ({tickets.length})
          </button>

          <button
            type="button"
            onClick={() => setTab("kyc")}
            className={`kiosk-focus rounded-[12px] px-4 py-2 text-[15px] font-bold transition-colors ${
              tab === "kyc"
                ? "bg-[#0A3678] text-white"
                : "border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#EBF2FD]"
            }`}
          >
            KYC Accounts ({pendingAccounts.length} Pending)
          </button>

          {isManagerOrSub && (
            <button
              type="button"
              onClick={() => setTab("ledger")}
              className={`kiosk-focus rounded-[12px] px-4 py-2 text-[15px] font-bold transition-colors ${
                tab === "ledger"
                  ? "bg-[#0A3678] text-white"
                  : "border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#EBF2FD]"
              }`}
            >
              Ledger
            </button>
          )}

          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => setTab("staffMgmt")}
                className={`kiosk-focus rounded-[12px] px-4 py-2 text-[15px] font-bold transition-colors ${
                  tab === "staffMgmt"
                    ? "bg-[#0A3678] text-white"
                    : "border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#EBF2FD]"
                }`}
              >
                Staff Logins (Admin)
              </button>
              <button
                type="button"
                onClick={() => setTab("audit")}
                className={`kiosk-focus rounded-[12px] px-4 py-2 text-[15px] font-bold transition-colors ${
                  tab === "audit"
                    ? "bg-[#0A3678] text-white"
                    : "border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#EBF2FD]"
                }`}
              >
                Audit Logs (Admin)
              </button>
            </>
          )}
        </nav>

        {actionError && (
          <div
            role="alert"
            className="rounded-[14px] border-2 border-[#B91C1C] bg-[#FEF2F2] p-3.5 text-[16px] font-bold text-[#B91C1C]"
          >
            {actionError}
          </div>
        )}
        {actionSuccess && (
          <div
            role="status"
            className="rounded-[14px] border-2 border-[#15803D] bg-[#F0FDF4] p-3.5 text-[16px] font-bold text-[#15803D]"
          >
            {actionSuccess}
          </div>
        )}

        {/* TAB 1: PRIORITY-ORDERED COUNTER QUEUE */}
        {tab === "queue" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ["ALL", "All"],
                    ["PENDING_APPROVAL", "Pending Approval"],
                    ["WAITING", "Waiting"],
                    ["APPROVED", "Approved"],
                    ["SERVED", "Served"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setQueueFilter(key)}
                    className={`rounded-full border px-3.5 py-1.5 text-[13px] font-bold transition-colors ${
                      queueFilter === key
                        ? "border-[#0A3678] bg-[#0A3678] text-white"
                        : "border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#EBF2FD]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-64">
                <input
                  type="text"
                  value={queueSearch}
                  onChange={(e) => setQueueSearch(e.target.value)}
                  placeholder="Search token, name, branch…"
                  className="kiosk-focus min-h-10 w-full rounded-[12px] border border-[#CBD5E1] bg-white py-1.5 pr-3 pl-9 text-[14px] font-semibold"
                />
                <Icon
                  name="search"
                  size={16}
                  className="pointer-events-none absolute top-3 left-3 text-[#64748B]"
                />
              </div>
            </div>

            {/* Mobile Cards */}
            <div className="space-y-3 md:hidden">
              {filteredTickets.length === 0 ? (
                <div className="kiosk-card p-6 text-center text-[15px] font-semibold text-[#475569]">
                  No tickets match this filter.
                </div>
              ) : (
                filteredTickets.map((t) => (
                  <div key={t.id} className="kiosk-card space-y-2.5 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-[22px] font-black tabular-nums text-[#0A3678]">
                          {t.token}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-black ${
                            t.priority === "HIGH"
                              ? "bg-[#FEE2E2] text-[#B91C1C]"
                              : t.priority === "MEDIUM"
                                ? "bg-[#FEF3C7] text-[#92400E]"
                                : "bg-[#E0F2FE] text-[#0369A1]"
                          }`}
                        >
                          {t.priority || "STANDARD"}
                        </span>
                      </div>
                      <span className="text-[13px] font-bold text-[#475569]">{t.status}</span>
                    </div>
                    <div className="text-[15px]">
                      <p className="font-bold text-[#0F172A]">
                        {t.name || "—"} •{" "}
                        <span className="uppercase text-[#0A3678]">{t.type}</span>
                      </p>
                      <p className="text-[14px] tabular-nums text-[#475569]">
                        {t.branchCode || "GSB-0142"} • {t.maskedAccount || "—"} •{" "}
                        {t.amount !== undefined && t.amount !== null
                          ? formatIndianCurrency(t.amount)
                          : "—"}
                      </p>
                    </div>
                    <div className="pt-1">{renderTicketAction(t)}</div>
                  </div>
                ))
              )}
            </div>

            {/* Desktop Table */}
            <section className="kiosk-card hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-[14px]">
                <thead className="border-b border-[#DCE4EE] bg-[#EBF2FD] text-[#0A3678]">
                  <tr>
                    <th className="px-3 py-3 font-bold">Token &amp; Priority</th>
                    <th className="px-3 py-3 font-bold">Branch</th>
                    <th className="px-3 py-3 font-bold">Service</th>
                    <th className="px-3 py-3 font-bold">Customer &amp; Account</th>
                    <th className="px-3 py-3 font-bold">Amount</th>
                    <th className="px-3 py-3 font-bold">Status</th>
                    <th className="px-3 py-3 font-bold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {filteredTickets.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-[#475569]">
                        No tickets match this filter.
                      </td>
                    </tr>
                  ) : (
                    filteredTickets.map((t) => (
                      <tr key={t.id} className="hover:bg-[#F8FAFC]">
                        <td className="px-3 py-3 whitespace-nowrap">
                          <span className="text-[18px] font-black tabular-nums text-[#0A3678]">
                            {t.token}
                          </span>
                          <span
                            className={`ml-1.5 rounded-full px-2 py-0.5 text-[11px] font-black ${
                              t.priority === "HIGH"
                                ? "bg-[#FEE2E2] text-[#B91C1C]"
                                : t.priority === "MEDIUM"
                                  ? "bg-[#FEF3C7] text-[#92400E]"
                                  : "bg-[#E0F2FE] text-[#0369A1]"
                            }`}
                          >
                            {t.priority || "STANDARD"}
                          </span>
                        </td>
                        <td className="px-3 py-3 font-semibold whitespace-nowrap">
                          {t.branchCode || "GSB-0142"}
                        </td>
                        <td className="px-3 py-3 font-bold uppercase">
                          {t.type}
                          {t.otpVerified && (
                            <span className="ml-1.5 rounded bg-[#DCFCE7] px-1.5 py-0.5 text-[11px] text-[#15803D]">
                              OTP ✓
                            </span>
                          )}
                          {t.message && (
                            <p className="mt-0.5 text-[12px] font-normal normal-case text-[#475569]">
                              {t.message}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <p className="font-bold text-[#0F172A]">{t.name || "—"}</p>
                          <p className="text-[12px] whitespace-nowrap tabular-nums text-[#475569]">
                            {t.maskedAccount || "—"}
                          </p>
                        </td>
                        <td className="px-3 py-3 font-bold whitespace-nowrap tabular-nums">
                          {t.amount !== undefined && t.amount !== null
                            ? formatIndianCurrency(t.amount)
                            : "—"}
                        </td>
                        <td className="px-3 py-3 font-bold whitespace-nowrap">{t.status}</td>
                        <td className="px-3 py-3 whitespace-nowrap">{renderTicketAction(t)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </section>
          </div>
        )}

        {/* TAB 2: KYC NEW USER APPLICATIONS (SUB-MANAGER & MANAGER VERIFY BUTTON -> SMS) */}
        {tab === "kyc" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setKycPendingOnly((prev) => !prev)}
                className={`rounded-full border px-4 py-1.5 text-[13px] font-bold transition-colors ${
                  kycPendingOnly
                    ? "border-[#D97706] bg-[#FEF3C7] text-[#92400E]"
                    : "border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#EBF2FD]"
                }`}
              >
                {kycPendingOnly
                  ? `Showing Pending Only (${pendingAccounts.length})`
                  : "Show Pending Only"}
              </button>
            </div>

            <section className="kiosk-card overflow-x-auto">
              <table className="w-full border-collapse text-left text-[15px]">
                <thead className="border-b border-[#DCE4EE] bg-[#EBF2FD] text-[#0A3678]">
                  <tr>
                    <th className="px-4 py-3 font-bold">Branch</th>
                    <th className="px-4 py-3 font-bold">Applicant &amp; KYC</th>
                    <th className="px-4 py-3 font-bold">Mobile &amp; Account</th>
                    <th className="px-4 py-3 font-bold">Balance</th>
                    <th className="px-4 py-3 font-bold">Status</th>
                    <th className="px-4 py-3 font-bold">Verification</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {displayedAccounts.map((a) => (
                    <tr
                      key={a.id}
                      className={a.status === "PENDING_VERIFICATION" ? "bg-[#FFFBEB]" : ""}
                    >
                      <td className="px-4 py-3 font-bold">{a.bankCode}</td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-[#0F172A]">{a.holderName}</p>
                        <p className="text-[13px] text-[#475569]">
                          {a.kycIdType}: ****{a.kycIdLast4} • {a.accountType}
                        </p>
                        <p className="text-[12px] text-[#64748B]">{a.address}</p>
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        <p className="font-semibold">{a.maskedAccount}</p>
                        <p className="text-[13px] text-[#475569]">{a.maskedMobile}</p>
                      </td>
                      <td className="px-4 py-3 font-bold tabular-nums">
                        {formatIndianCurrency(a.balance)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-3 py-1 text-[12px] font-bold ${
                            a.status === "ACTIVE"
                              ? "bg-[#DCFCE7] text-[#15803D]"
                              : a.status === "PENDING_VERIFICATION"
                                ? "bg-[#FEF3C7] text-[#92400E]"
                                : "bg-[#FEE2E2] text-[#B91C1C]"
                          }`}
                        >
                          {a.status}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {a.status === "PENDING_VERIFICATION" ? (
                          isManagerOrSub ? (
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => handleVerifyKyc(a, true)}
                                className="rounded-[10px] bg-[#15803D] px-3.5 py-1.5 text-[14px] font-bold text-white hover:bg-[#166534]"
                              >
                                Verify &amp; Send SMS
                              </button>
                              <button
                                type="button"
                                onClick={() => handleVerifyKyc(a, false)}
                                className="rounded-[10px] border border-[#B91C1C] bg-white px-3 py-1.5 text-[14px] font-bold text-[#B91C1C] hover:bg-[#FEF2F2]"
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-[13px] font-bold text-[#92400E]">
                              Sub-Manager / Manager Only
                            </span>
                          )
                        ) : (
                          <span className="text-[13px] text-[#475569]">
                            By {a.verifiedBy || "SYSTEM"}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        )}

        {/* TAB 3: LEDGER */}
        {tab === "ledger" && isManagerOrSub && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ["ALL", "All Entries"],
                    ["CREDIT", "Credit"],
                    ["DEBIT", "Debit"],
                    ["FD_LOCK", "FD Lock"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setLedgerFilter(key)}
                    className={`rounded-full border px-3.5 py-1.5 text-[13px] font-bold transition-colors ${
                      ledgerFilter === key
                        ? "border-[#0A3678] bg-[#0A3678] text-white"
                        : "border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#EBF2FD]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <input
                type="text"
                value={ledgerSearch}
                onChange={(e) => setLedgerSearch(e.target.value)}
                placeholder="Search A/C, note, staff…"
                aria-label="Filter ledger entries"
                className="kiosk-focus w-full rounded-[12px] border border-[#CBD5E1] bg-white px-3.5 py-2 text-[14px] font-medium sm:w-64"
              />
            </div>

            <section className="kiosk-card overflow-x-auto">
              <table className="w-full border-collapse text-left text-[15px]">
                <thead className="border-b border-[#DCE4EE] bg-[#EBF2FD] text-[#0A3678]">
                  <tr>
                    <th className="px-4 py-3 font-bold">ID</th>
                    <th className="px-4 py-3 font-bold">Entry Type</th>
                    <th className="px-4 py-3 font-bold">Amount</th>
                    <th className="px-4 py-3 font-bold">Before → After</th>
                    <th className="px-4 py-3 font-bold">Description</th>
                    <th className="px-4 py-3 font-bold">Performed By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {filteredLedger.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-[#475569]">
                        No ledger entries match this filter.
                      </td>
                    </tr>
                  ) : (
                    filteredLedger.map((l) => (
                      <tr key={l.id} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                          #{l.id} (A/C {l.accountId})
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[12px] font-black ${
                              l.entryType === "CREDIT"
                                ? "bg-[#DCFCE7] text-[#15803D]"
                                : l.entryType === "FD_LOCK"
                                  ? "bg-[#FEF3C7] text-[#92400E]"
                                  : "bg-[#FEE2E2] text-[#B91C1C]"
                            }`}
                          >
                            {l.entryType}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-bold whitespace-nowrap tabular-nums">
                          {formatIndianCurrency(l.amount)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                          {formatIndianCurrency(l.balanceBefore)} →{" "}
                          <strong>{formatIndianCurrency(l.balanceAfter)}</strong>
                        </td>
                        <td className="px-4 py-3">{l.description}</td>
                        <td className="px-4 py-3 font-semibold whitespace-nowrap">
                          {l.performedBy}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </section>
          </div>
        )}

        {/* TAB 4: STAFF MANAGEMENT (ADMIN MANAGER ONLY) */}
        {tab === "staffMgmt" && isAdmin && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.3fr_1fr]">
            <section className="kiosk-card overflow-x-auto">
              <table className="w-full border-collapse text-left text-[15px]">
                <thead className="border-b border-[#DCE4EE] bg-[#EBF2FD] text-[#0A3678]">
                  <tr>
                    <th className="px-4 py-3 font-bold">Username</th>
                    <th className="px-4 py-3 font-bold">Role &amp; Office</th>
                    <th className="px-4 py-3 font-bold">Status</th>
                    <th className="px-4 py-3 font-bold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {staffList.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-3">
                        <p className="font-bold text-[#0F172A]">{u.fullName}</p>
                        <code className="text-[13px] text-[#475569]">{u.username}</code>
                      </td>
                      <td className="px-4 py-3 font-semibold">
                        {u.role} ({u.zoneCode})
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[12px] font-bold ${
                            u.active
                              ? "bg-[#DCFCE7] text-[#15803D]"
                              : "bg-[#FEE2E2] text-[#B91C1C]"
                          }`}
                        >
                          {u.active ? "ACTIVE" : "DISABLED"}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {u.username !== session.username && (
                          <button
                            type="button"
                            onClick={() => {
                              void toggleAdminStaff(u.id)
                                .then(refreshData)
                                .catch((e: Error) => setActionError(e.message));
                            }}
                            className="rounded-[10px] border border-[#0A3678] px-3 py-1.5 text-[13px] font-bold text-[#0A3678] hover:bg-[#EBF2FD]"
                          >
                            {u.active ? "Disable" : "Enable / Unlock"}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setActionError(undefined);
                void createAdminStaff({
                  username: newUsername,
                  password: newPassword,
                  fullName: newFullName,
                  role: newRole,
                  zoneCode: newZone,
                })
                  .then(() => {
                    setActionSuccess(`Created staff account ${newUsername}`);
                    setNewUsername("");
                    setNewPassword("");
                    setNewFullName("");
                    return refreshData();
                  })
                  .catch((err: Error) => setActionError(err.message));
              }}
              className="kiosk-card space-y-3.5 p-5"
            >
              <h2 className="text-[19px] font-black text-[#0A3678]">Add Staff Login</h2>
              <input
                type="text"
                required
                placeholder="Username (e.g. officer.counter3)"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                className="kiosk-focus min-h-11 w-full rounded-[12px] border border-[#CBD5E1] bg-[#FFFDF9] px-3 text-[15px] font-semibold"
              />
              <input
                type="text"
                required
                placeholder="Full Name"
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
                className="kiosk-focus min-h-11 w-full rounded-[12px] border border-[#CBD5E1] bg-[#FFFDF9] px-3 text-[15px] font-semibold"
              />
              <input
                type="password"
                required
                minLength={8}
                placeholder="Password (min 8 chars)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="kiosk-focus min-h-11 w-full rounded-[12px] border border-[#CBD5E1] bg-[#FFFDF9] px-3 text-[15px] font-semibold"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as "SUB_MANAGER" | "OFFICER")}
                  className="kiosk-focus min-h-11 rounded-[12px] border border-[#CBD5E1] bg-white px-2 text-[14px] font-semibold"
                >
                  <option value="OFFICER">OFFICER</option>
                  <option value="SUB_MANAGER">SUB_MANAGER</option>
                </select>
                <select
                  value={newZone}
                  onChange={(e) => setNewZone(e.target.value as "ALL" | "OFFICE_1" | "OFFICE_2")}
                  className="kiosk-focus min-h-11 rounded-[12px] border border-[#CBD5E1] bg-white px-2 text-[14px] font-semibold"
                >
                  <option value="OFFICE_1">OFFICE_1 (Rampur)</option>
                  <option value="OFFICE_2">OFFICE_2 (Tenali)</option>
                  <option value="ALL">ALL</option>
                </select>
              </div>
              <button
                type="submit"
                className="kiosk-focus-on-primary min-h-12 w-full rounded-[12px] bg-[#0A3678] font-bold text-white hover:bg-[#08295C]"
              >
                Create Staff Account
              </button>
            </form>
          </div>
        )}

        {/* TAB 5: SECURITY AUDIT LOGS (ADMIN MANAGER ONLY) */}
        {tab === "audit" && isAdmin && (
          <div className="space-y-3">
            <div className="relative max-w-sm">
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Filter by actor, action, details…"
                className="kiosk-focus min-h-10 w-full rounded-[12px] border border-[#CBD5E1] bg-white py-1.5 pr-3 pl-9 text-[14px] font-semibold"
              />
              <Icon
                name="search"
                size={16}
                className="pointer-events-none absolute top-3 left-3 text-[#64748B]"
              />
            </div>

            <section className="kiosk-card overflow-x-auto">
              <table className="w-full border-collapse text-left text-[14px]">
                <thead className="border-b border-[#DCE4EE] bg-[#EBF2FD] text-[#0A3678]">
                  <tr>
                    <th className="px-4 py-3 font-bold">Time</th>
                    <th className="px-4 py-3 font-bold">Actor (Role)</th>
                    <th className="px-4 py-3 font-bold">Action</th>
                    <th className="px-4 py-3 font-bold">Target</th>
                    <th className="px-4 py-3 font-bold">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {filteredAudits.map((a) => (
                    <tr key={a.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-2.5 tabular-nums text-[#475569]">
                        {new Date(a.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 font-bold">
                        {a.actorUsername} ({a.actorRole})
                      </td>
                      <td className="px-4 py-2.5 font-black text-[#0A3678]">{a.action}</td>
                      <td className="px-4 py-2.5">
                        {a.targetType} #{a.targetId}
                      </td>
                      <td className="px-4 py-2.5 text-[#334155]">{a.details || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
