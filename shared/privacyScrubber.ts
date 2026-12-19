/**
 * Shared privacy & sensitive-data scrubber (pure TypeScript, zero Node-only imports).
 * Reused identically on client (`src/buddy/`) and handlers (`shared/buddyHandler.ts`, `shared/ttsHandler.ts`).
 */

const SENSITIVE_TERMS_PATTERN =
  /(?:\b(?:pin|pinnu|otp|otpi|cvv|mpin|password|passcode|pasword|atm\s*pin)\b|पिन|ओटीपी|एमपिन|पासवर्ड|పిన్|ఓటీపీ|ఓటిపి|ఎంపిన్|పాస్‌?వర్డ్)/iu;

/** Detects ATM PIN, OTP, CVV, MPIN, password, and Hindi/Telugu/Tenglish/Hinglish equivalents. */
export function isSensitiveBuddyText(text: string): boolean {
  return SENSITIVE_TERMS_PATTERN.test(text);
}

/**
 * Redacts digit runs of 8+ digits (account numbers, Aadhaar, phone numbers)
 * to `[REDACTED_NUMBER]` while preserving currency amounts like `5000`, `80,000`, `200000`, `1.5 lakh`.
 */
export function redactLongDigitRunsPreserveAmounts(text: string): string {
  const redactSpaced = text.replace(/\b\d{4}(?:[\s-]\d{4}){1,3}\b/g, (match) => {
    const digits = match.replace(/\D/g, "");
    return digits.length >= 8 ? "[REDACTED_NUMBER]" : match;
  });
  return redactSpaced.replace(/\b\d{8,}\b/g, "[REDACTED_NUMBER]");
}
