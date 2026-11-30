const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
] as const;

const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
] as const;

function twoDigitsInWords(n: number): string {
  if (n === 0) return "";
  if (n < 20) return ONES[n];
  const ten = Math.floor(n / 10);
  const unit = n % 10;
  return unit > 0 ? `${TENS[ten]} ${ONES[unit]}` : TENS[ten];
}

function belowCroreInWords(n: number): string {
  const parts: string[] = [];

  const lakhs = Math.floor(n / 100_000);
  const afterLakhs = n % 100_000;
  if (lakhs > 0) {
    parts.push(`${twoDigitsInWords(lakhs)} Lakh`);
  }

  const thousands = Math.floor(afterLakhs / 1_000);
  const afterThousands = afterLakhs % 1_000;
  if (thousands > 0) {
    parts.push(`${twoDigitsInWords(thousands)} Thousand`);
  }

  const hundreds = Math.floor(afterThousands / 100);
  const remainder = afterThousands % 100;
  if (hundreds > 0) {
    parts.push(`${ONES[hundreds]} Hundred`);
  }

  if (remainder > 0) {
    parts.push(twoDigitsInWords(remainder));
  }

  return parts.join(" ");
}

function integerInIndianWords(n: number): string {
  if (n === 0) return "Zero";
  const crores = Math.floor(n / 10_000_000);
  const rest = n % 10_000_000;
  const parts: string[] = [];

  if (crores > 0) {
    const croreWords = crores >= 100 ? integerInIndianWords(crores) : belowCroreInWords(crores);
    parts.push(`${croreWords} Crore`);
  }

  if (rest > 0) {
    parts.push(belowCroreInWords(rest));
  }

  return parts.join(" ");
}

export function rupeesInWords(amount: number): string {
  if (!Number.isFinite(amount) || amount < 0) {
    return "Rupees Zero Only";
  }
  const whole = Math.round(amount);
  return `Rupees ${integerInIndianWords(whole)} Only`;
}

export function formatINR(amount: number): string {
  if (!Number.isFinite(amount)) {
    return "₹0";
  }
  const isNegative = amount < 0;
  const rounded = Math.round(Math.abs(amount));
  const digits = String(rounded);
  if (digits.length <= 3) {
    return `${isNegative ? "-" : ""}₹${digits}`;
  }
  const lastThree = digits.slice(-3);
  const leading = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${isNegative ? "-" : ""}₹${leading},${lastThree}`;
}
