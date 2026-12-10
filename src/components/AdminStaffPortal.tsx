import { useCallback, useEffect, useState } from "react";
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
import { Icon } from "./Icon";

export interface AdminStaffPortalProps {
  session: StaffSession;
  onLogout: () => void;
  onBackToKiosk: () => void;
  onOpenSmsInbox: () => void;
}

type PortalTab = "queue" | "kyc" | "ledger" | "staffMgmt" | "audit";

export function AdminStaffPortal({
  session,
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

  // New staff form (ADMIN only)
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newFullName, setNewFullName] = useState("");
  const [newRole, setNewRole] = useState<"SUB_MANAGER" | "OFFICER">("OFFICER");
  const [newZone, setNewZone] = useState<"ALL" | "OFFICE_1" | "OFFICE_2">("OFFICE_1");

  const refreshData = useCallback(async () => {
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
    } catch (err) {
      if (err instanceof ApiHttpError && err.status === 401) {
        onLogout();
      }
    }
  }, [isAdmin, isManagerOrSub, onLogout]);

  useEffect(() => {
    void refreshData();
    const id = window.setInterval(() => void refreshData(), 4_000);
    return () => window.clearInterval(id);
  }, [refreshData]);

  const pendingAccounts = accounts.filter((a) => a.status === "PENDING_VERIFICATION");

  return (
    <main className="min-h-screen bg-[#FFFBF5] p-4 text-[#111827] md:p-8">
      <div className="mx-auto max-w-[1280px]">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#E5E7EB] pb-5">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-[18px] border-2 border-[#0B3D91] bg-white text-[#0B3D91]">
              <Icon name="staff" size={34} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#0B3D91] px-3 py-0.5 text-[13px] font-black text-white">
                  {session.role}
                </span>
                <span className="rounded-full bg-[#FEF3C7] px-3 py-0.5 text-[13px] font-bold text-[#92400E]">
                  Scope: {session.zoneCode}
                </span>
              </div>
              <h1 className="mt-1 text-[26px] font-black md:text-[34px]">{session.fullName}</h1>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onOpenSmsInbox}
              className="rounded-[14px] border-2 border-[#F59E0B] bg-[#FEF3C7] px-4 py-2.5 text-[16px] font-bold text-[#92400E]"
            >
              Demo SMS Log
            </button>
            <button
              type="button"
              onClick={onBackToKiosk}
              className="rounded-[14px] border-2 border-[#0B3D91] bg-white px-4 py-2.5 text-[16px] font-bold text-[#0B3D91]"
            >
              Customer Kiosk
            </button>
            <button
              type="button"
              onClick={() => {
                void logoutStaff().finally(onLogout);
              }}
              className="rounded-[14px] border-2 border-[#B91C1C] bg-white px-4 py-2.5 text-[16px] font-bold text-[#B91C1C]"
            >
              Sign Out
            </button>
          </div>
        </header>

        {/* Stats row */}
        <section className="mt-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-[18px] border-2 border-[#E5E7EB] bg-white p-4">
            <p className="text-[16px] font-semibold text-[#4B5563]">Slips Today</p>
            <p className="mt-1 text-[32px] font-black text-[#0B3D91]">{stats.slipsToday}</p>
          </div>
          <div className="rounded-[18px] border-2 border-[#E5E7EB] bg-white p-4">
            <p className="text-[16px] font-semibold text-[#4B5563]">Pending KYC Verifications</p>
            <p className="mt-1 text-[32px] font-black text-[#B45309]">{pendingAccounts.length}</p>
          </div>
          <div className="rounded-[18px] border-2 border-[#E5E7EB] bg-white p-4">
            <p className="text-[16px] font-semibold text-[#4B5563]">Active Tickets</p>
            <p className="mt-1 text-[32px] font-black text-[#0B3D91]">{tickets.length}</p>
          </div>
          <div className="rounded-[18px] border-2 border-[#E5E7EB] bg-white p-4">
            <p className="text-[16px] font-semibold text-[#4B5563]">Staff Calls</p>
            <p className="mt-1 text-[32px] font-black text-[#0B3D91]">{stats.staffCalls}</p>
          </div>
        </section>

        {/* Role-scoped Navigation Tabs */}
        <nav className="mt-6 flex flex-wrap gap-2 border-b-2 border-[#E5E7EB] pb-3">
          <button
            type="button"
            onClick={() => setTab("queue")}
            className={`rounded-[14px] px-4 py-2.5 text-[17px] font-bold ${
              tab === "queue" ? "bg-[#0B3D91] text-white" : "border border-[#CBD5E1] bg-white text-[#111827]"
            }`}
          >
            Counter Queue ({tickets.length})
          </button>

          <button
            type="button"
            onClick={() => setTab("kyc")}
            className={`rounded-[14px] px-4 py-2.5 text-[17px] font-bold ${
              tab === "kyc" ? "bg-[#0B3D91] text-white" : "border border-[#CBD5E1] bg-white text-[#111827]"
            }`}
          >
            KYC Accounts ({pendingAccounts.length} Pending)
          </button>

          {isManagerOrSub && (
            <button
              type="button"
              onClick={() => setTab("ledger")}
              className={`rounded-[14px] px-4 py-2.5 text-[17px] font-bold ${
                tab === "ledger" ? "bg-[#0B3D91] text-white" : "border border-[#CBD5E1] bg-white text-[#111827]"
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
                className={`rounded-[14px] px-4 py-2.5 text-[17px] font-bold ${
                  tab === "staffMgmt" ? "bg-[#0B3D91] text-white" : "border border-[#CBD5E1] bg-white text-[#111827]"
                }`}
              >
                Staff Logins (Admin)
              </button>
              <button
                type="button"
                onClick={() => setTab("audit")}
                className={`rounded-[14px] px-4 py-2.5 text-[17px] font-bold ${
                  tab === "audit" ? "bg-[#0B3D91] text-white" : "border border-[#CBD5E1] bg-white text-[#111827]"
                }`}
              >
                Audit Logs (Admin)
              </button>
            </>
          )}
        </nav>

        {actionError && (
          <div role="alert" className="mt-4 rounded-[14px] border-2 border-[#B91C1C] bg-[#FEF2F2] p-3 text-[17px] font-bold text-[#B91C1C]">
            {actionError}
          </div>
        )}
        {actionSuccess && (
          <div role="status" className="mt-4 rounded-[14px] border-2 border-[#15803D] bg-[#F0FDF4] p-3 text-[17px] font-bold text-[#15803D]">
            {actionSuccess}
          </div>
        )}

        {/* TAB 1: PRIORITY-ORDERED COUNTER QUEUE */}
        {tab === "queue" && (
          <section className="mt-5 overflow-x-auto rounded-[20px] border-2 border-[#E5E7EB] bg-white">
            <table className="w-full border-collapse text-left text-[17px]">
              <thead className="border-b-2 border-[#E5E7EB] bg-[#EFF6FF] text-[#0B3D91]">
                <tr>
                  <th className="px-4 py-3 font-bold">Token &amp; Priority</th>
                  <th className="px-4 py-3 font-bold">Branch</th>
                  <th className="px-4 py-3 font-bold">Service</th>
                  <th className="px-4 py-3 font-bold">Customer &amp; Account</th>
                  <th className="px-4 py-3 font-bold">Amount</th>
                  <th className="px-4 py-3 font-bold">Status</th>
                  <th className="px-4 py-3 font-bold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {tickets.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-[#4B5563]">
                      No tickets in queue.
                    </td>
                  </tr>
                ) : (
                  tickets.map((t) => {
                    const isServed = t.status.toUpperCase() === "SERVED";
                    const needsMgr = t.status.toUpperCase() === "PENDING_APPROVAL";
                    return (
                      <tr key={t.id}>
                        <td className="px-4 py-3">
                          <span className="text-[22px] font-black text-[#0B3D91]">{t.token}</span>
                          <span
                            className={`ml-2 rounded-full px-2.5 py-0.5 text-[12px] font-black ${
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
                        <td className="px-4 py-3 font-semibold">{t.branchCode || "GSB-0142"}</td>
                        <td className="px-4 py-3 font-bold uppercase">
                          {t.type}
                          {t.otpVerified && (
                            <span className="ml-2 rounded bg-[#DCFCE7] px-2 py-0.5 text-[12px] text-[#15803D]">
                              OTP ✓
                            </span>
                          )}
                          {t.message && <p className="text-[14px] font-normal text-[#4B5563]">{t.message}</p>}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-bold">{t.name || "—"}</p>
                          <p className="text-[14px] text-[#4B5563]">{t.maskedAccount || "—"}</p>
                        </td>
                        <td className="px-4 py-3 font-bold">
                          {t.amount !== undefined && t.amount !== null ? formatIndianCurrency(t.amount) : "—"}
                        </td>
                        <td className="px-4 py-3 font-bold">{t.status}</td>
                        <td className="px-4 py-3">
                          {isServed ? (
                            <span className="font-bold text-[#15803D]">Served ({t.handledBy})</span>
                          ) : needsMgr ? (
                            isManagerOrSub ? (
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActionError(undefined);
                                    void approveTicket(t.id, true, "High-value approved")
                                      .then(() => {
                                        setActionSuccess(`Approved high-value token ${t.token}`);
                                        return refreshData();
                                      })
                                      .catch((e) => setActionError(e.message));
                                  }}
                                  className="rounded-[12px] bg-[#15803D] px-3 py-2 text-[15px] font-bold text-white"
                                >
                                  Approve High-Value
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    void approveTicket(t.id, false, "Declined")
                                      .then(refreshData)
                                      .catch((e) => setActionError(e.message));
                                  }}
                                  className="rounded-[12px] border border-[#B91C1C] px-3 py-2 text-[15px] font-bold text-[#B91C1C]"
                                >
                                  Reject
                                </button>
                              </div>
                            ) : (
                              <span className="text-[14px] font-bold text-[#B45309]">
                                Sub-Manager / Manager Approval Required
                              </span>
                            )
                          ) : t.status === "REJECTED" ? (
                            <span className="font-bold text-[#B91C1C]">Rejected</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setActionError(undefined);
                                void serveTicket(t.id)
                                  .then(() => {
                                    setActionSuccess(`Settled & marked ${t.token} as SERVED`);
                                    return refreshData();
                                  })
                                  .catch((e) => setActionError(e.message));
                              }}
                              className="rounded-[12px] bg-[#0B3D91] px-4 py-2 text-[15px] font-bold text-white hover:bg-[#082f70]"
                            >
                              Settle &amp; Mark Served
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </section>
        )}

        {/* TAB 2: KYC NEW USER APPLICATIONS (SUB-MANAGER & MANAGER VERIFY BUTTON -> SMS) */}
        {tab === "kyc" && (
          <section className="mt-5 overflow-x-auto rounded-[20px] border-2 border-[#E5E7EB] bg-white">
            <table className="w-full border-collapse text-left text-[16px]">
              <thead className="border-b-2 border-[#E5E7EB] bg-[#EFF6FF] text-[#0B3D91]">
                <tr>
                  <th className="px-4 py-3 font-bold">Branch</th>
                  <th className="px-4 py-3 font-bold">Applicant &amp; KYC</th>
                  <th className="px-4 py-3 font-bold">Mobile &amp; Account</th>
                  <th className="px-4 py-3 font-bold">Balance</th>
                  <th className="px-4 py-3 font-bold">Status</th>
                  <th className="px-4 py-3 font-bold">Verification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {accounts.map((a) => (
                  <tr key={a.id} className={a.status === "PENDING_VERIFICATION" ? "bg-[#FFFBEB]" : ""}>
                    <td className="px-4 py-3 font-bold">{a.bankCode}</td>
                    <td className="px-4 py-3">
                      <p className="font-bold">{a.holderName}</p>
                      <p className="text-[14px] text-[#4B5563]">
                        {a.kycIdType}: ****{a.kycIdLast4} • {a.accountType}
                      </p>
                      <p className="text-[13px] text-[#6B7280]">{a.address}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold">{a.maskedAccount}</p>
                      <p className="text-[14px] text-[#4B5563]">{a.maskedMobile}</p>
                    </td>
                    <td className="px-4 py-3 font-bold">{formatIndianCurrency(a.balance)}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-3 py-1 text-[13px] font-bold ${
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
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setActionError(undefined);
                                void verifyKycAccount(a.id, true, "Verified in portal")
                                  .then(() => {
                                    setActionSuccess(`Verified ${a.holderName} & sent activation SMS!`);
                                    return refreshData();
                                  })
                                  .catch((e) => setActionError(e.message));
                              }}
                              className="rounded-[12px] bg-[#15803D] px-4 py-2 font-bold text-white hover:bg-[#166534]"
                            >
                              Verify &amp; Send SMS
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void verifyKycAccount(a.id, false, "Document mismatch")
                                  .then(refreshData)
                                  .catch((e) => setActionError(e.message));
                              }}
                              className="rounded-[12px] border border-[#B91C1C] px-3 py-2 font-bold text-[#B91C1C]"
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-[14px] font-bold text-[#92400E]">
                            Sub-Manager / Manager Only
                          </span>
                        )
                      ) : (
                        <span className="text-[14px] text-[#4B5563]">By {a.verifiedBy || "SYSTEM"}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {/* TAB 3: DOUBLE-ENTRY LEDGER */}
        {tab === "ledger" && isManagerOrSub && (
          <section className="mt-5 overflow-x-auto rounded-[20px] border-2 border-[#E5E7EB] bg-white">
            <table className="w-full border-collapse text-left text-[16px]">
              <thead className="border-b-2 border-[#E5E7EB] bg-[#EFF6FF] text-[#0B3D91]">
                <tr>
                  <th className="px-4 py-3 font-bold">ID</th>
                  <th className="px-4 py-3 font-bold">Entry Type</th>
                  <th className="px-4 py-3 font-bold">Amount</th>
                  <th className="px-4 py-3 font-bold">Before → After</th>
                  <th className="px-4 py-3 font-bold">Description</th>
                  <th className="px-4 py-3 font-bold">Performed By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {ledger.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-3">#{l.id} (A/C ID {l.accountId})</td>
                    <td className="px-4 py-3 font-bold">{l.entryType}</td>
                    <td className="px-4 py-3 font-bold">{formatIndianCurrency(l.amount)}</td>
                    <td className="px-4 py-3">
                      {formatIndianCurrency(l.balanceBefore)} → <strong>{formatIndianCurrency(l.balanceAfter)}</strong>
                    </td>
                    <td className="px-4 py-3">{l.description}</td>
                    <td className="px-4 py-3 font-semibold">{l.performedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {/* TAB 4: STAFF MANAGEMENT (ADMIN MANAGER ONLY) */}
        {tab === "staffMgmt" && isAdmin && (
          <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-[1.3fr_1fr]">
            <section className="overflow-x-auto rounded-[20px] border-2 border-[#E5E7EB] bg-white">
              <table className="w-full border-collapse text-left text-[16px]">
                <thead className="border-b-2 border-[#E5E7EB] bg-[#EFF6FF] text-[#0B3D91]">
                  <tr>
                    <th className="px-4 py-3 font-bold">Username</th>
                    <th className="px-4 py-3 font-bold">Role &amp; Office</th>
                    <th className="px-4 py-3 font-bold">Status</th>
                    <th className="px-4 py-3 font-bold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {staffList.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-3">
                        <p className="font-bold">{u.fullName}</p>
                        <code className="text-[14px] text-[#4B5563]">{u.username}</code>
                      </td>
                      <td className="px-4 py-3 font-semibold">{u.role} ({u.zoneCode})</td>
                      <td className="px-4 py-3 font-bold">{u.active ? "ACTIVE" : "DISABLED"}</td>
                      <td className="px-4 py-3">
                        {u.username !== session.username && (
                          <button
                            type="button"
                            onClick={() => {
                              void toggleAdminStaff(u.id).then(refreshData).catch((e) => setActionError(e.message));
                            }}
                            className="rounded-[10px] border border-[#0B3D91] px-3 py-1.5 text-[14px] font-bold text-[#0B3D91]"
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
                  .catch((err) => setActionError(err.message));
              }}
              className="rounded-[20px] border-2 border-[#E5E7EB] bg-white p-5 space-y-3"
            >
              <h2 className="text-[20px] font-black text-[#0B3D91]">Add Staff Login</h2>
              <input
                type="text"
                required
                placeholder="Username (e.g. officer.counter3)"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                className="min-h-11 w-full rounded-[12px] border border-[#94A3B8] px-3"
              />
              <input
                type="text"
                required
                placeholder="Full Name"
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
                className="min-h-11 w-full rounded-[12px] border border-[#94A3B8] px-3"
              />
              <input
                type="password"
                required
                minLength={8}
                placeholder="Password (min 8 chars)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="min-h-11 w-full rounded-[12px] border border-[#94A3B8] px-3"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as "SUB_MANAGER" | "OFFICER")}
                  className="min-h-11 rounded-[12px] border border-[#94A3B8] px-2"
                >
                  <option value="OFFICER">OFFICER</option>
                  <option value="SUB_MANAGER">SUB_MANAGER</option>
                </select>
                <select
                  value={newZone}
                  onChange={(e) => setNewZone(e.target.value as "ALL" | "OFFICE_1" | "OFFICE_2")}
                  className="min-h-11 rounded-[12px] border border-[#94A3B8] px-2"
                >
                  <option value="OFFICE_1">OFFICE_1 (Rampur)</option>
                  <option value="OFFICE_2">OFFICE_2 (Tenali)</option>
                  <option value="ALL">ALL</option>
                </select>
              </div>
              <button
                type="submit"
                className="min-h-12 w-full rounded-[14px] bg-[#0B3D91] font-bold text-white"
              >
                Create Staff Account
              </button>
            </form>
          </div>
        )}

        {/* TAB 5: IMMUTABLE SECURITY AUDIT LOGS (ADMIN MANAGER ONLY) */}
        {tab === "audit" && isAdmin && (
          <section className="mt-5 overflow-x-auto rounded-[20px] border-2 border-[#E5E7EB] bg-white">
            <table className="w-full border-collapse text-left text-[15px]">
              <thead className="border-b-2 border-[#E5E7EB] bg-[#EFF6FF] text-[#0B3D91]">
                <tr>
                  <th className="px-4 py-3 font-bold">Time</th>
                  <th className="px-4 py-3 font-bold">Actor (Role)</th>
                  <th className="px-4 py-3 font-bold">Action</th>
                  <th className="px-4 py-3 font-bold">Target</th>
                  <th className="px-4 py-3 font-bold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {auditLogs.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-2.5 text-[#4B5563]">{new Date(a.createdAt).toLocaleString()}</td>
                    <td className="px-4 py-2.5 font-bold">{a.actorUsername} ({a.actorRole})</td>
                    <td className="px-4 py-2.5 font-black text-[#0B3D91]">{a.action}</td>
                    <td className="px-4 py-2.5">{a.targetType} #{a.targetId}</td>
                    <td className="px-4 py-2.5 text-[#374151]">{a.details || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>
    </main>
  );
}
