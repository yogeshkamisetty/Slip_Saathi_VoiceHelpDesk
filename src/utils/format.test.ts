import { describe, expect, it } from "vitest";
import { formatTicketTime, maskAccountNumber } from "./format";

describe("src/utils/format", () => {
  it("formats ISO timestamps into readable clock times and preserves already-formatted times", () => {
    expect(formatTicketTime("10:42 AM")).toBe("10:42 AM");
    expect(formatTicketTime("")).toBe("—");
    const formatted = formatTicketTime("2026-06-18T05:12:00.000Z");
    expect(formatted).toMatch(/\d{1,2}:\d{2}\s?(am|pm|AM|PM)/);
  });

  it("masks account numbers leaving only the last 4 digits grouped in fours", () => {
    expect(maskAccountNumber("123456784521")).toBe("XXXX XXXX 4521");
    expect(maskAccountNumber("50123456789")).toBe("XXX XXXX 6789");
  });
});
