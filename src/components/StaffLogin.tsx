import { useState } from "react";
import { Icon } from "./Icon";

export interface StaffLoginProps {
  onSubmit: (passcode: string) => void;
  error?: string;
}

export function StaffLogin({ onSubmit, error }: StaffLoginProps) {
  const [passcode, setPasscode] = useState("");

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#FFFBF5] p-6 text-[#111827]">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit(passcode);
        }}
        className="w-full max-w-lg rounded-[20px] border-2 border-[#E5E7EB] bg-white p-6 md:p-8"
      >
        <div className="flex h-20 w-20 items-center justify-center rounded-[20px] border-2 border-[#0B3D91] bg-[#EFF6FF] text-[#0B3D91]">
          <Icon name="staff" size={44} />
        </div>

        <h1 className="mt-6 text-[36px] font-bold leading-snug md:text-[44px]">Staff desk login</h1>

        <label htmlFor="staff-passcode" className="mt-6 block text-[20px] font-bold text-[#111827]">
          Enter staff passcode
        </label>
        <input
          id="staff-passcode"
          type="password"
          inputMode="numeric"
          autoComplete="current-password"
          value={passcode}
          onChange={(event) => setPasscode(event.target.value)}
          className="kiosk-focus mt-2 min-h-16 w-full rounded-[20px] border-2 border-[#4B5563] bg-white px-5 text-[28px] font-bold tracking-[0.3em] text-[#111827]"
        />

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-center gap-2.5 rounded-[16px] border-2 border-[#B91C1C] bg-[#FEF2F2] px-4 py-3 text-[20px] font-bold text-[#B91C1C]"
          >
            <Icon name="warning" size={26} className="shrink-0" />
            <span className="break-words">{error}</span>
          </div>
        )}

        <button
          type="submit"
          className="kiosk-focus-on-primary mt-6 flex min-h-16 w-full items-center justify-center rounded-[20px] border-2 border-[#0B3D91] bg-[#0B3D91] px-6 py-4 text-[22px] font-bold text-white hover:bg-[#082f70]"
        >
          Open staff desk
        </button>
      </form>
    </main>
  );
}
