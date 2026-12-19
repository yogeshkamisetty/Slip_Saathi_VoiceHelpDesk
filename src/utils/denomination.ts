export interface CashDenominationBreakdown {
  "500": number;
  "200": number;
  "100": number;
  "50": number;
  "20": number;
  "10": number;
  coins: number;
}

export const EMPTY_DENOMINATION_BREAKDOWN: CashDenominationBreakdown = {
  "500": 0,
  "200": 0,
  "100": 0,
  "50": 0,
  "20": 0,
  "10": 0,
  coins: 0,
};

export const NOTE_DENOMINATIONS = ["500", "200", "100", "50", "20", "10"] as const;

export function calculateDenominationSum(breakdown: CashDenominationBreakdown): number {
  return (
    Math.max(0, breakdown["500"]) * 500 +
    Math.max(0, breakdown["200"]) * 200 +
    Math.max(0, breakdown["100"]) * 100 +
    Math.max(0, breakdown["50"]) * 50 +
    Math.max(0, breakdown["20"]) * 20 +
    Math.max(0, breakdown["10"]) * 10 +
    Math.max(0, breakdown.coins)
  );
}

export function hasDenominationMismatch(
  breakdown: CashDenominationBreakdown,
  expectedAmount: number,
): boolean {
  const sum = calculateDenominationSum(breakdown);
  return sum > 0 && expectedAmount > 0 && sum !== expectedAmount;
}

export function isWithdrawn2000NoteQuery(value: string | number): boolean {
  if (typeof value === "number") return value === 2000;
  return /\b2000\b|2,000/.test(value);
}

export const NOTE_2000_WARNING_TEXT =
  "₹2,000 notes are withdrawn from active circulation. Check your branch or RBI exchange rules instead of filling a normal teller deposit slip.";
