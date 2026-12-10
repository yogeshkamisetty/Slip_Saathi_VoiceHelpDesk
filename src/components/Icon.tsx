import type { ReactNode } from "react";
import type { StepIconName } from "../types";

export type IconName =
  | StepIconName
  | "deposit"
  | "withdraw"
  | "other"
  | "phone"
  | "mic"
  | "speaker"
  | "repeat"
  | "staff"
  | "back"
  | "settings"
  | "camera"
  | "check"
  | "warning"
  | "print"
  | "edit"
  | "backspace"
  | "close"
  | "clock"
  | "keypad"
  | "shield"
  | "search"
  | "refresh"
  | "lock"
  | "logout";

export interface IconProps {
  name: IconName;
  size?: number;
  className?: string;
}

export function Icon({ name, size = 36, className }: IconProps) {
  const paths: Record<IconName, ReactNode> = {
    language: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18" />
        <path d="M12 3a14.5 14.5 0 0 1 0 18" />
        <path d="M12 3a14.5 14.5 0 0 0 0 18" />
      </>
    ),
    purpose: (
      <>
        <path d="M3 9l9-5 9 5" />
        <path d="M4 9h16v11H4z" />
        <path d="M8 13v4M12 13v4M16 13v4" />
      </>
    ),
    account: (
      <>
        <rect x="2.5" y="5" width="19" height="14" rx="2.5" />
        <path d="M2.5 10h19" />
        <path d="M6.5 15h5" />
      </>
    ),
    passbook: (
      <>
        <path d="M5 3.5h12.5A1.5 1.5 0 0 1 19 5v15H6.5A1.5 1.5 0 0 1 5 18.5z" />
        <path d="M8 8h8M8 12h8M8 16h5" />
      </>
    ),
    name: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 20.5a8 8 0 0 1 16 0" />
      </>
    ),
    amount: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M8.5 7.5h7M8.5 10.5h7" />
        <path d="M10.5 7.5c3.5 0 3.5 5.5 0 5.5H8.5l6 4.5" />
      </>
    ),
    notes: (
      <>
        <rect x="3" y="6" width="18" height="12" rx="2" />
        <circle cx="12" cy="12" r="2.5" />
        <path d="M6.5 9.5h.01M17.5 14.5h.01" />
      </>
    ),
    fd: (
      <>
        <rect x="3" y="4" width="18" height="16" rx="2.5" />
        <path d="M8 9h8M8 13h5" />
        <circle cx="16.5" cy="14.5" r="2.5" />
      </>
    ),
    address: (
      <>
        <path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10z" />
        <circle cx="12" cy="11" r="2.2" />
      </>
    ),
    summary: (
      <>
        <rect x="5" y="3" width="14" height="18" rx="2" />
        <path d="M8.5 8h7M8.5 12h7M8.5 16h4.5" />
      </>
    ),
    done: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="m8 12.2 2.8 2.8L16.5 9" />
      </>
    ),
    help: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M9.5 9.2a2.6 2.6 0 1 1 4.2 2.1c-1.1.8-1.7 1.4-1.7 2.7" />
        <path d="M12 17.8h.01" />
      </>
    ),
    deposit: (
      <>
        <path d="M3 10l9-6 9 6" />
        <path d="M5 10v10h14V10" />
        <path d="M12 11v7" />
        <path d="m9 15 3 3 3-3" />
      </>
    ),
    withdraw: (
      <>
        <path d="M3 10l9-6 9 6" />
        <path d="M5 10v10h14V10" />
        <path d="M12 18v-7" />
        <path d="m9 14 3-3 3 3" />
      </>
    ),
    other: (
      <>
        <circle cx="8.5" cy="9" r="3.2" />
        <path d="M3 20a5.8 5.8 0 0 1 11 0" />
        <path d="M14 5h7v7h-3.5L15 14.5V12h-1z" />
      </>
    ),
    phone: (
      <path d="M6.8 3.5h3.1l1.8 4.6-2.1 2a15.5 15.5 0 0 0 4.8 4.8l2-2.1 4.6 1.8v3.1a3 3 0 0 1-3.2 3A16.8 16.8 0 0 1 3.8 6.7a3 3 0 0 1 3-3.2z" />
    ),
    mic: (
      <>
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5.5 11a6.5 6.5 0 0 0 13 0" />
        <path d="M12 17.5V21M8.5 21h7" />
      </>
    ),
    speaker: (
      <>
        <path d="M11 5 6.5 9H3v6h3.5L11 19z" />
        <path d="M15.5 8.5a5 5 0 0 1 0 7" />
        <path d="M18.5 5.8a8.8 8.8 0 0 1 0 12.4" />
      </>
    ),
    repeat: (
      <>
        <path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5" />
        <path d="M20 4v4.5h-4.5" />
        <path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.5" />
        <path d="M4 20v-4.5h4.5" />
      </>
    ),
    staff: (
      <>
        <circle cx="12" cy="7.5" r="3.8" />
        <path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" />
      </>
    ),
    back: <path d="m15 18-6-6 6-6" />,
    settings: (
      <>
        <circle cx="12" cy="12" r="3.2" />
        <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.2a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.2a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.2a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.2a1.7 1.7 0 0 0-1.4 1z" />
      </>
    ),
    camera: (
      <>
        <path d="M3 7.5h3.8L8.6 4.5h6.8l1.8 3H21v12H3z" />
        <circle cx="12" cy="13.5" r="3.8" />
      </>
    ),
    check: <path d="m4.5 12.5 5 5 10-11" />,
    warning: (
      <>
        <path d="M12 3.2 2.2 20.5h19.6z" />
        <path d="M12 9.5v4.8" />
        <path d="M12 17.5h.01" />
      </>
    ),
    print: (
      <>
        <path d="M6.5 8.5V3.5h11v5" />
        <path d="M6.5 17.5H3.5v-9h17v9h-3" />
        <rect x="6.5" y="13.5" width="11" height="7" />
      </>
    ),
    edit: (
      <>
        <path d="M4 20h4.2L19.5 8.7 15.3 4.5 4 15.8z" />
        <path d="m13.2 6.6 4.2 4.2" />
      </>
    ),
    backspace: (
      <>
        <path d="M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z" />
        <path d="m12 9.5 5 5M17 9.5l-5 5" />
      </>
    ),
    close: <path d="m6 6 12 12M18 6 6 18" />,
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3.5 2" />
      </>
    ),
    keypad: (
      <>
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="M8 7h.01M12 7h.01M16 7h.01M8 11.5h.01M12 11.5h.01M16 11.5h.01M8 16h.01M12 16h.01M16 16h.01" />
      </>
    ),
    shield: (
      <>
        <path d="M12 3 4.5 6.2v5.6c0 4.6 3.2 8.2 7.5 9.2 4.3-1 7.5-4.6 7.5-9.2V6.2z" />
        <path d="m9 12 2 2 4-4" />
      </>
    ),
    search: (
      <>
        <circle cx="11" cy="11" r="6.5" />
        <path d="m16 16 4.5 4.5" />
      </>
    ),
    refresh: (
      <>
        <path d="M20 11a8 8 0 0 0-14.3-4.7L4 8.5" />
        <path d="M4 4v4.5h4.5" />
        <path d="M4 13a8 8 0 0 0 14.3 4.7L20 15.5" />
        <path d="M20 20v-4.5h-4.5" />
      </>
    ),
    lock: (
      <>
        <rect x="5" y="11" width="14" height="9" rx="2" />
        <path d="M8 11V7.5a4 4 0 0 1 8 0V11" />
      </>
    ),
    logout: (
      <>
        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
        <path d="m16 17 5-5-5-5" />
        <path d="M21 12H9" />
      </>
    ),
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {paths[name]}
    </svg>
  );
}
