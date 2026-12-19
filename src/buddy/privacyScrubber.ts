import {
  isSensitiveBuddyText,
  redactLongDigitRunsPreserveAmounts,
} from "../../shared/privacyScrubber";

export { isSensitiveBuddyText, redactLongDigitRunsPreserveAmounts };

export function scrubBuddyInput(raw: string): {
  sensitive: boolean;
  sanitized: string;
} {
  const trimmed = raw.trim();
  return {
    sensitive: isSensitiveBuddyText(trimmed),
    sanitized: redactLongDigitRunsPreserveAmounts(trimmed),
  };
}
