import { useState } from "react";
import { DEMO_STAFF_CREDENTIALS } from "../data/seed";
import { BrandLogo } from "./BrandLogo";
import { Icon } from "./Icon";

export interface StaffLoginProps {
  onSubmit: (username: string, password: string) => void;
  error?: string;
  busy?: boolean;
}

export function StaffLogin({ onSubmit, error, busy }: StaffLoginProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-16 text-[#111827] md:px-6">
      <div className="kiosk-step-enter w-full max-w-lg space-y-5">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit(username.trim(), password);
          }}
          className="kiosk-card overflow-hidden border-[#0A3678]/25!"
        >
          <div className="border-b border-[#DCE4EE] bg-[#EBF2FD] px-6 py-5 md:px-8">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[16px] bg-[#0A3678] text-white shadow-xs">
                <BrandLogo size={32} tone="light" />
              </div>
              <div>
                <p className="text-[12px] font-black uppercase tracking-wider text-[#0A3678]">
                  Slip Saathi • Grameen Sahakari Bank • Local Demo Mode
                </p>
                <h1 className="text-[24px] font-black leading-tight text-[#0F172A] md:text-[30px]">
                  Bank Personnel Login
                </h1>
              </div>
            </div>
          </div>

          <div className="p-6 md:p-8">
            <p className="text-[15px] font-medium text-[#475569]">
              Unified sign-in for Main Bank Manager, Sub-Managers, and Counter Officers. All data stays on-device in IndexedDB.
            </p>

            <div className="mt-5 space-y-4">
              <div>
                <label htmlFor="staff-username" className="block text-[15px] font-bold text-[#0F172A]">
                  Staff Username
                </label>
                <input
                  id="staff-username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter staff username"
                  className="kiosk-focus mt-1.5 min-h-12 w-full rounded-[14px] border-2 border-[#CBD5E1] bg-[#FFFDF9] px-4 text-[17px] font-semibold text-[#0F172A]"
                />
              </div>

              <div>
                <label htmlFor="staff-password" className="block text-[15px] font-bold text-[#0F172A]">
                  Password
                </label>
                <input
                  id="staff-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="kiosk-focus mt-1.5 min-h-12 w-full rounded-[14px] border-2 border-[#CBD5E1] bg-[#FFFDF9] px-4 text-[17px] font-semibold text-[#0F172A]"
                />
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="mt-4 flex items-center gap-2.5 rounded-[14px] border-2 border-[#B91C1C] bg-[#FEF2F2] px-4 py-3 text-[15px] font-bold text-[#B91C1C]"
              >
                <Icon name="warning" size={20} className="shrink-0" />
                <span className="break-words">{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="kiosk-focus-on-primary mt-6 flex min-h-13 w-full items-center justify-center gap-2 rounded-[16px] bg-gradient-to-b from-[#0F4C9C] to-[#0A3678] px-6 py-3 text-[18px] font-bold text-white shadow-[0_8px_20px_rgb(10_54_120/20%)] disabled:opacity-60"
            >
              <Icon name="staff" size={20} />
              <span>{busy ? "Signing in…" : "Sign in to Bank Portal"}</span>
            </button>
          </div>
        </form>

        <div className="grid grid-cols-3 gap-2.5 text-center text-[12px] font-bold text-[#475569]">
          <div className="rounded-[12px] border border-[#DCE4EE] bg-white px-2.5 py-2">
            <p className="text-[#0A3678]">ADMIN</p>
            <p className="mt-0.5 font-medium">All offices &amp; audit</p>
          </div>
          <div className="rounded-[12px] border border-[#DCE4EE] bg-white px-2.5 py-2">
            <p className="text-[#0A3678]">SUB-MANAGER</p>
            <p className="mt-0.5 font-medium">Branch KYC &amp; P1</p>
          </div>
          <div className="rounded-[12px] border border-[#DCE4EE] bg-white px-2.5 py-2">
            <p className="text-[#0A3678]">OFFICER</p>
            <p className="mt-0.5 font-medium">Counter settlement</p>
          </div>
        </div>

        <details className="kiosk-card p-4 text-[13px]">
          <summary className="flex cursor-pointer items-center justify-between font-black text-[#0A3678]">
            <span>Demo Credentials (Local Sandbox)</span>
            <span className="rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] text-[#92400E]">
              Tap to view
            </span>
          </summary>
          <p className="mt-2 text-[12px] text-[#475569]">
            Stored as salted SHA-256 hashes inside browser IndexedDB (`slip-saathi-local-db`). Click any row to fill:
          </p>
          <div className="mt-2.5 space-y-1.5">
            {DEMO_STAFF_CREDENTIALS.map((cred) => (
              <button
                key={cred.username}
                type="button"
                onClick={() => {
                  setUsername(cred.username);
                  setPassword(cred.password);
                }}
                className="kiosk-focus flex w-full flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#DCE4EE] bg-[#F8FAFC] px-3 py-2 text-left hover:bg-[#EBF2FD]"
              >
                <span className="font-mono font-bold text-[#0F172A]">{cred.username}</span>
                <span className="text-[11px] font-bold text-[#0A3678]">
                  {cred.role} • {cred.zone}
                </span>
              </button>
            ))}
          </div>
        </details>
      </div>
    </main>
  );
}
