/**
 * Pure-TS counter for genuine privacy/OTP safety blocks triggered during this session.
 * Never stores any user text, digits, or secrets — only a count.
 */

const SAFETY_COUNT_KEY = "slip-saathi.safety-blocks";
let inMemoryCount = 0;

export function recordPrivacySafetyBlock(): number {
  const next = getPrivacySafetyBlockCount() + 1;
  inMemoryCount = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SAFETY_COUNT_KEY, String(next));
    } catch {
      // Ignore storage restrictions
    }
  }
  return next;
}

export function getPrivacySafetyBlockCount(): number {
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(SAFETY_COUNT_KEY);
      if (raw !== null) {
        const n = Number(raw);
        if (Number.isFinite(n) && n >= 0) {
          inMemoryCount = Math.floor(n);
        }
      }
    } catch {
      // Fall back to in-memory counter
    }
  }
  return inMemoryCount;
}
