import type { NoteDenomination, Notes, TFn } from "../types";

export const ALL_DENOMINATIONS: readonly NoteDenomination[] = [
  "500",
  "200",
  "100",
  "50",
  "20",
  "10",
  "5",
  "2",
  "1",
];

export const PRIMARY_DENOMINATIONS: readonly NoteDenomination[] = [
  "500",
  "200",
  "100",
  "50",
  "20",
  "10",
];

export function formatIndianCurrency(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

export function maskAccountNumber(accountNumber: string): string {
  const clean = accountNumber.replace(/\s+/g, "");
  if (!clean) return "";
  const masked = clean.length <= 4 ? clean : `${"X".repeat(clean.length - 4)}${clean.slice(-4)}`;

  const groups: string[] = [];
  let index = masked.length;
  while (index > 0) {
    const start = Math.max(0, index - 4);
    groups.unshift(masked.slice(start, index));
    index = start;
  }
  return groups.join(" ");
}

export function getOrderedDenominations(notes?: Notes): NoteDenomination[] {
  return ALL_DENOMINATIONS.filter(
    (denom) => PRIMARY_DENOMINATIONS.includes(denom) || Boolean(notes && (notes[denom] ?? 0) > 0),
  );
}

export function translateLabel(
  t: TFn,
  key: string,
  fallback: string,
  params?: Record<string, string | number>,
): string {
  const translated = t(key, params);
  if (translated && translated !== key) {
    return translated;
  }
  if (!params) {
    return fallback;
  }
  return Object.entries(params).reduce(
    (acc, [paramKey, value]) => acc.replace(`{${paramKey}}`, String(value)),
    fallback,
  );
}

/**
 * Converts ISO 8601 timestamps from the backend into readable local clock time (e.g. "10:42 AM"),
 * while passing already-formatted strings straight through.
 */
export function formatTicketTime(createdAt: string): string {
  if (!createdAt) return "—";
  if (!createdAt.includes("T")) return createdAt;
  const parsed = new Date(createdAt);
  if (Number.isNaN(parsed.getTime())) return createdAt;
  return parsed.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}
