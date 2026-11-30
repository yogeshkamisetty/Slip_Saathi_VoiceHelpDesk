import { describe, expect, it } from "vitest";
import { formatINR, rupeesInWords } from "./words";

describe("src/logic/words", () => {
  it("converts amounts to Indian English words accurately", () => {
    expect(rupeesInWords(205)).toBe("Rupees Two Hundred Five Only");
    expect(rupeesInWords(150000)).toBe("Rupees One Lakh Fifty Thousand Only");
    expect(rupeesInWords(12345678)).toBe(
      "Rupees One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight Only",
    );
    expect(rupeesInWords(0)).toBe("Rupees Zero Only");
  });

  it("formats Indian currency strings with lakhs/crores commas", () => {
    expect(formatINR(150000)).toBe("₹1,50,000");
    expect(formatINR(12345678)).toBe("₹1,23,45,678");
    expect(formatINR(205)).toBe("₹205");
    expect(formatINR(12500)).toBe("₹12,500");
  });
});
