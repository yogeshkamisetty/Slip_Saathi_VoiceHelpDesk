import { useState } from "react";
import {
  ApiHttpError,
  changeStaffPassword,
  createAdminStaff,
  resetLocalDemoData,
  resetStaffPassword,
  toggleAdminStaff,
  verifyAuditChain,
  type AuditChainVerificationResult,
  type AuditLogView,
  type StaffUserView,
} from "../../api";
import type { StaffSession } from "../../types";

export interface AdminStaffTabProps {
  session: StaffSession;
  staffList: StaffUserView[];
  onRefresh: () => Promise<void>;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

export function AdminStaffTab({
  session,
  staffList,
  onRefresh,
  onSuccess,
  onError,
}: AdminStaffTabProps) {
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newFullName, setNewFullName] = useState("");
  const [newRole, setNewRole] = useState<"SUB_MANAGER" | "OFFICER">("OFFICER");
  const [newZone, setNewZone] = useState<"ALL" | "OFFICE_1" | "OFFICE_2">("OFFICE_1");

  const [resetTargetId, setResetTargetId] = useState<number | null>(null);
  const [resetPw, setResetPw] = useState("");

  const [curPw, setCurPw] = useState("");
  const [myNewPw, setMyNewPw] = useState("");

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.35fr_1fr]">
      <div className="space-y-4">
        <section className="kiosk-card overflow-x-auto">
          <table className="w-full border-collapse text-left text-[14px]">
            <thead className="border-b border-[#DCE4EE] bg-[#EBF2FD] text-[#0A3678]">
              <tr>
                <th className="px-4 py-3 font-bold">Staff User</th>
                <th className="px-4 py-3 font-bold">Role &amp; Zone</th>
                <th className="px-4 py-3 font-bold">Status</th>
                <th className="px-4 py-3 font-bold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {staffList.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3">
                    <p className="font-bold text-[#0F172A]">{u.fullName}</p>
                    <code className="text-[12px] text-[#475569]">{u.username}</code>
                  </td>
                  <td className="px-4 py-3 font-semibold">
                    {u.role} ({u.zoneCode})
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        u.active ? "bg-[#DCFCE7] text-[#15803D]" : "bg-[#FEE2E2] text-[#B91C1C]"
                      }`}
                    >
                      {u.active ? "ACTIVE" : "DISABLED"}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      {u.username !== session.username && (
                        <button
                          type="button"
                          onClick={() => {
                            void toggleAdminStaff(u.id)
                              .then(() => {
                                onSuccess(`Updated status for ${u.username}`);
                                return onRefresh();
                              })
                              .catch((e: Error) => onError(e.message));
                          }}
                          className="rounded-[8px] border border-[#0A3678] px-2.5 py-1 text-[12px] font-bold text-[#0A3678] hover:bg-[#EBF2FD]"
                        >
                          {u.active ? "Disable" : "Enable"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setResetTargetId(u.id);
                          setResetPw("");
                        }}
                        className="rounded-[8px] border border-[#D97706] px-2.5 py-1 text-[12px] font-bold text-[#92400E] hover:bg-[#FEF3C7]"
                      >
                        Reset PW
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {resetTargetId !== null && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void resetStaffPassword(resetTargetId, resetPw)
                .then(() => {
                  onSuccess("Password reset successfully.");
                  setResetTargetId(null);
                  setResetPw("");
                  return onRefresh();
                })
                .catch((err) => onError(err instanceof ApiHttpError ? err.message : "Reset failed."));
            }}
            className="kiosk-card flex flex-wrap items-center gap-2.5 border-[#D97706]! p-4"
          >
            <input
              type="password"
              required
              minLength={8}
              value={resetPw}
              onChange={(e) => setResetPw(e.target.value)}
              placeholder="New password (min 8 chars)"
              className="kiosk-focus min-h-10 flex-1 rounded-[10px] border border-[#CBD5E1] px-3 text-[14px]"
            />
            <button
              type="submit"
              className="rounded-[10px] bg-[#D97706] px-4 py-2 text-[13px] font-bold text-white"
            >
              Confirm Reset
            </button>
            <button
              type="button"
              onClick={() => setResetTargetId(null)}
              className="rounded-[10px] border border-[#CBD5E1] px-3 py-2 text-[13px] font-bold text-[#334155]"
            >
              Cancel
            </button>
          </form>
        )}
      </div>

      <div className="space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void createAdminStaff({
              username: newUsername,
              password: newPassword,
              fullName: newFullName,
              role: newRole,
              zoneCode: newZone,
            })
              .then(() => {
                onSuccess(`Created staff account ${newUsername}`);
                setNewUsername("");
                setNewPassword("");
                setNewFullName("");
                return onRefresh();
              })
              .catch((err: Error) => onError(err.message));
          }}
          className="kiosk-card space-y-3 p-5"
        >
          <h2 className="text-[18px] font-black text-[#0A3678]">Add Staff Login</h2>
          <input
            type="text"
            required
            placeholder="Username (e.g. officer.counter3)"
            value={newUsername}
            onChange={(e) => setNewUsername(e.target.value)}
            className="kiosk-focus min-h-10 w-full rounded-[10px] border border-[#CBD5E1] bg-[#FFFDF9] px-3 text-[14px] font-semibold"
          />
          <input
            type="text"
            required
            placeholder="Full Name"
            value={newFullName}
            onChange={(e) => setNewFullName(e.target.value)}
            className="kiosk-focus min-h-10 w-full rounded-[10px] border border-[#CBD5E1] bg-[#FFFDF9] px-3 text-[14px] font-semibold"
          />
          <input
            type="password"
            required
            minLength={8}
            placeholder="Password (min 8 chars)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="kiosk-focus min-h-10 w-full rounded-[10px] border border-[#CBD5E1] bg-[#FFFDF9] px-3 text-[14px] font-semibold"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as "SUB_MANAGER" | "OFFICER")}
              className="kiosk-focus min-h-10 rounded-[10px] border border-[#CBD5E1] bg-white px-2 text-[14px] font-semibold"
            >
              <option value="OFFICER">OFFICER</option>
              <option value="SUB_MANAGER">SUB_MANAGER</option>
            </select>
            <select
              value={newZone}
              onChange={(e) => setNewZone(e.target.value as "ALL" | "OFFICE_1" | "OFFICE_2")}
              className="kiosk-focus min-h-10 rounded-[10px] border border-[#CBD5E1] bg-white px-2 text-[14px] font-semibold"
            >
              <option value="OFFICE_1">OFFICE_1 (Rampur)</option>
              <option value="OFFICE_2">OFFICE_2 (Tenali)</option>
              <option value="ALL">ALL</option>
            </select>
          </div>
          <button
            type="submit"
            className="kiosk-focus-on-primary min-h-11 w-full rounded-[10px] bg-[#0A3678] font-bold text-white hover:bg-[#08295C]"
          >
            Create Staff Account
          </button>
        </form>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void changeStaffPassword(curPw, myNewPw)
              .then(() => {
                onSuccess("Your password was updated.");
                setCurPw("");
                setMyNewPw("");
              })
              .catch((err: Error) => onError(err.message));
          }}
          className="kiosk-card space-y-2.5 p-4"
        >
          <h3 className="text-[16px] font-black text-[#0A3678]">Change My Password</h3>
          <input
            type="password"
            required
            placeholder="Current password"
            value={curPw}
            onChange={(e) => setCurPw(e.target.value)}
            className="kiosk-focus min-h-10 w-full rounded-[10px] border border-[#CBD5E1] px-3 text-[14px]"
          />
          <input
            type="password"
            required
            minLength={8}
            placeholder="New password (min 8 chars)"
            value={myNewPw}
            onChange={(e) => setMyNewPw(e.target.value)}
            className="kiosk-focus min-h-10 w-full rounded-[10px] border border-[#CBD5E1] px-3 text-[14px]"
          />
          <button
            type="submit"
            className="kiosk-focus min-h-10 w-full rounded-[10px] border-2 border-[#0A3678] bg-white text-[14px] font-bold text-[#0A3678]"
          >
            Update Password
          </button>
        </form>

        <div className="kiosk-card space-y-2 border-[#B91C1C]/40! p-4">
          <p className="text-[14px] font-black text-[#B91C1C]">Local Demo Sandbox</p>
          <p className="text-[12px] text-[#475569]">
            Wipe IndexedDB (`slip-saathi-local-db`) and re-seed fresh demo accounts, staff logins, and opening ledger rows.
          </p>
          <button
            type="button"
            onClick={() => {
              void resetLocalDemoData().then(() => {
                onSuccess("Local demo database reset & re-seeded.");
                return onRefresh();
              });
            }}
            className="kiosk-focus min-h-10 w-full rounded-[10px] border-2 border-[#B91C1C] bg-white text-[13px] font-bold text-[#B91C1C] hover:bg-[#FEF2F2]"
          >
            Reset Local Demo Data
          </button>
        </div>
      </div>
    </div>
  );
}

export interface AdminAuditTabProps {
  auditLogs: AuditLogView[];
  auditSearch: string;
  onSearchChange: (val: string) => void;
}

export function AdminAuditTab({ auditLogs, auditSearch, onSearchChange }: AdminAuditTabProps) {
  const [chainResult, setChainResult] = useState<AuditChainVerificationResult | null>(null);
  const [verifying, setVerifying] = useState(false);

  const q = auditSearch.trim().toLowerCase();
  const filtered = !q
    ? auditLogs
    : auditLogs.filter(
        (a) =>
          a.actorUsername.toLowerCase().includes(q) ||
          a.action.toLowerCase().includes(q) ||
          (a.details ?? "").toLowerCase().includes(q) ||
          a.targetType.toLowerCase().includes(q),
      );

  const handleVerifyChain = async () => {
    setVerifying(true);
    try {
      setChainResult(await verifyAuditChain());
    } catch (err) {
      setChainResult({
        valid: false,
        checkedCount: auditLogs.length,
        reason: err instanceof Error ? err.message : "Unable to verify audit chain.",
      });
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <input
          type="text"
          value={auditSearch}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Filter by actor, action, details…"
          className="kiosk-focus min-h-10 w-full max-w-sm rounded-[12px] border border-[#CBD5E1] bg-white px-3 text-[14px] font-semibold"
        />
        <button
          type="button"
          onClick={() => void handleVerifyChain()}
          disabled={verifying}
          className="kiosk-focus min-h-10 rounded-[12px] border-2 border-[#0A3678] bg-white px-4 py-1.5 text-[13px] font-bold text-[#0A3678] hover:bg-[#EBF2FD] disabled:opacity-60"
        >
          {verifying ? "Verifying SHA-256…" : "Verify Hash Chain"}
        </button>
      </div>

      {chainResult && (
        <div
          role="status"
          className={`rounded-[12px] border-2 px-4 py-2.5 text-[13px] font-bold ${
            chainResult.valid
              ? "border-[#15803D] bg-[#F0FDF4] text-[#15803D]"
              : "border-[#B91C1C] bg-[#FEF2F2] text-[#B91C1C]"
          }`}
        >
          {chainResult.valid ? (
            <span>
              SHA-256 Audit Chain INTACT — {chainResult.checkedCount} entries verified (tip:{" "}
              <code className="font-mono">{chainResult.tipHash?.slice(0, 12)}…</code>).
            </span>
          ) : (
            <span>
              Integrity Check FAILED: {chainResult.reason ?? "Tamper detected."}
            </span>
          )}
        </div>
      )}

      <section className="kiosk-card overflow-x-auto">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="border-b border-[#DCE4EE] bg-[#EBF2FD] text-[#0A3678]">
            <tr>
              <th className="px-3 py-2.5 font-bold">Time</th>
              <th className="px-3 py-2.5 font-bold">Actor</th>
              <th className="px-3 py-2.5 font-bold">Action</th>
              <th className="px-3 py-2.5 font-bold">Target</th>
              <th className="px-3 py-2.5 font-bold">Details</th>
              <th className="px-3 py-2.5 font-bold">Chain Hash</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {filtered.map((a) => (
              <tr key={a.id} className="hover:bg-[#F8FAFC]">
                <td className="px-3 py-2 tabular-nums text-[#475569]">
                  {new Date(a.createdAt).toLocaleString()}
                </td>
                <td className="px-3 py-2 font-bold">
                  {a.actorUsername} ({a.actorRole})
                </td>
                <td className="px-3 py-2 font-black text-[#0A3678]">{a.action}</td>
                <td className="px-3 py-2">
                  {a.targetType} #{a.targetId}
                </td>
                <td className="px-3 py-2 text-[#334155]">{a.details || "—"}</td>
                <td className="px-3 py-2 font-mono text-[11px] text-[#64748B]">
                  {a.entryHash ? `${a.entryHash.slice(0, 10)}…` : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
