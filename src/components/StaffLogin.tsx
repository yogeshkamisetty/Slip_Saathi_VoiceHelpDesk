import { useState } from "react";
import { Icon } from "./Icon";

export interface StaffLoginProps {
  onSubmit: (username: string, password: string) => void;
  error?: string;
  busy?: boolean;
}

const DEMO_ACCOUNTS = [
  { role: "Main Bank Manager (ADMIN)", user: "manager.admin", pass: "Manager@123", scope: "All branches & audit logs" },
  { role: "Sub-Manager — Rampur", user: "submgr.office1", pass: "SubMgr1@123", scope: "Rampur (GSB-0142) KYC & P1" },
  { role: "Sub-Manager — Tenali", user: "submgr.office2", pass: "SubMgr2@123", scope: "Tenali (GSB-0143) KYC & P1" },
  { role: "Bank Officer 1 — Rampur", user: "officer.counter1", pass: "Officer1@123", scope: "Counter queue (GSB-0142)" },
  { role: "Bank Officer 2 — Tenali", user: "officer.counter2", pass: "Officer2@123", scope: "Counter queue (GSB-0143)" },
];

export function StaffLogin({ onSubmit, error, busy }: StaffLoginProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showDemoHelp, setShowDemoHelp] = useState(false);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#FFFBF5] p-6 text-[#111827]">
      <div className="w-full max-w-xl space-y-5">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit(username.trim(), password);
          }}
          className="rounded-[24px] border-2 border-[#E5E7EB] bg-white p-6 shadow-sm md:p-8"
        >
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-[18px] border-2 border-[#0B3D91] bg-[#EFF6FF] text-[#0B3D91]">
              <Icon name="staff" size={38} />
            </div>
            <div>
              <p className="text-[16px] font-bold uppercase tracking-wider text-[#0B3D91]">
                Grameen Sahakari Bank • Secure RBAC
              </p>
              <h1 className="text-[30px] font-black leading-tight md:text-[36px]">
                Bank Personnel Login
              </h1>
            </div>
          </div>

          <p className="mt-3 text-[18px] font-medium text-[#4B5563]">
            Unified portal for Main Bank Manager, Sub-Managers, and Counter Officers. Permissions apply automatically after sign-in.
          </p>

          <div className="mt-6 space-y-4">
            <div>
              <label htmlFor="staff-username" className="block text-[18px] font-bold text-[#111827]">
                Staff Username
              </label>
              <input
                id="staff-username"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. manager.admin"
                className="kiosk-focus mt-1.5 min-h-14 w-full rounded-[16px] border-2 border-[#94A3B8] bg-white px-4 text-[20px] font-semibold text-[#111827]"
              />
            </div>

            <div>
              <label htmlFor="staff-password" className="block text-[18px] font-bold text-[#111827]">
                Password
              </label>
              <input
                id="staff-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="kiosk-focus mt-1.5 min-h-14 w-full rounded-[16px] border-2 border-[#94A3B8] bg-white px-4 text-[20px] font-semibold text-[#111827]"
              />
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-4 flex items-center gap-2.5 rounded-[16px] border-2 border-[#B91C1C] bg-[#FEF2F2] px-4 py-3 text-[18px] font-bold text-[#B91C1C]"
            >
              <Icon name="warning" size={24} className="shrink-0" />
              <span className="break-words">{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="kiosk-focus-on-primary mt-6 flex min-h-16 w-full items-center justify-center rounded-[18px] border-2 border-[#0B3D91] bg-[#0B3D91] px-6 py-4 text-[22px] font-bold text-white hover:bg-[#082f70] disabled:opacity-60"
          >
            {busy ? "Signing in…" : "Sign in to Bank Portal"}
          </button>
        </form>

        <div className="rounded-[20px] border-2 border-[#DBEAFE] bg-[#EFF6FF] p-4">
          <button
            type="button"
            onClick={() => setShowDemoHelp((v) => !v)}
            className="flex w-full items-center justify-between text-left text-[18px] font-bold text-[#0B3D91]"
          >
            <span>Demo Staff Accounts (5 Seeded Logins)</span>
            <span>{showDemoHelp ? "Hide ▲" : "Show ▼"}</span>
          </button>
          {showDemoHelp && (
            <div className="mt-3 space-y-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <div
                  key={acc.user}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[#BFDBFE] bg-white px-3 py-2 text-[15px]"
                >
                  <div>
                    <p className="font-bold text-[#0B3D91]">{acc.role}</p>
                    <p className="text-[#4B5563]">
                      <code>{acc.user}</code> / <code>{acc.pass}</code> • {acc.scope}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setUsername(acc.user);
                      setPassword(acc.pass);
                    }}
                    className="rounded-[10px] border border-[#0B3D91] bg-[#EFF6FF] px-3 py-1 font-bold text-[#0B3D91] hover:bg-[#DBEAFE]"
                  >
                    Fill
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
