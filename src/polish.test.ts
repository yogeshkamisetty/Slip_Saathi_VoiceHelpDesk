import { afterEach, describe, expect, it, vi } from "vitest";
import { askSlipSaathiBuddy } from "./buddy/buddyRouter";
import { emitLiveSync, subscribeLiveSync } from "./data/liveSync";
import { setSimulatedOffline } from "./data/offlineMode";
import { createVoiceOutput } from "./speech/output";
import {
  calculateDenominationSum,
  EMPTY_DENOMINATION_BREAKDOWN,
  hasDenominationMismatch,
  isWithdrawn2000NoteQuery,
  NOTE_2000_WARNING_TEXT,
} from "./utils/denomination";
import { buildFamilyChecklistText } from "./utils/familyChecklist";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  setSimulatedOffline(false);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Slip Saathi polish upgrades", () => {
  it("calculates denomination sums, detects mismatches, and flags ₹2,000 note inquiries", () => {
    const breakdown = {
      ...EMPTY_DENOMINATION_BREAKDOWN,
      "500": 4,
      "200": 2,
      "100": 3,
      "50": 1,
      coins: 25,
    };
    const sum = calculateDenominationSum(breakdown);
    expect(sum).toBe(2775);
    expect(hasDenominationMismatch(breakdown, 2775)).toBe(false);
    expect(hasDenominationMismatch(breakdown, 3000)).toBe(true);
    expect(isWithdrawn2000NoteQuery(2000)).toBe(true);
    expect(isWithdrawn2000NoteQuery("I have a 2,000 note")).toBe(true);
    expect(NOTE_2000_WARNING_TEXT).toContain("withdrawn");
  });

  it("Simulate Village Offline Mode short-circuits Buddy and skips /api/speak with zero fetch calls", async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    setSimulatedOffline(true);

    const buddyRes = await askSlipSaathiBuddy({ text: "What is FD?", lang: "en" });
    expect(buddyRes.source).toBe("local-buddy");
    expect(buddyRes.fallbackReason).toBe("SIMULATED_OFFLINE");
    expect(buddyRes.intent).toBe("EXPLAIN");

    const speakBrowser = vi.fn().mockResolvedValue(true);
    const output = createVoiceOutput(
      {},
      { hasBrowserVoiceForLang: () => true, speakWithBrowserVoice: speakBrowser },
    );
    output.unlock();
    const ttsRes = await output.speakBuddyReply("en", "Local reply", { useElevenLabs: true });
    expect(ttsRes).toEqual({ played: true, provider: "browser" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("builds privacy-safe Family Helper checklists with token/steps and ZERO raw 8+ digit numbers", () => {
    const sampleSlip = {
      bankName: "Grameen Sahakari Bank",
      branchName: "Rampur Main",
      branchCode: "GSB-0142",
      date: "19 Dec 2026",
      token: "A-042",
      type: "deposit" as const,
      accountNumber: "123456784521",
      name: "SAVITRI DEVI",
      amount: 60000,
      amountWords: "Sixty Thousand Only",
    };

    for (const lang of ["en", "te", "hi"] as const) {
      const text = buildFamilyChecklistText(sampleSlip, lang);
      expect(text).toContain("A-042");
      expect(text).toContain("GSB-0142");
      expect(text).toContain("4521");
      expect(text).not.toContain("123456784521");
      expect(/\b\d{8,}\b/.test(text)).toBe(false);
      expect(text).toContain("QR");
    }
  });

  it("liveSync safely emits and unsubscribes even when BroadcastChannel is undefined", () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    const unsub = subscribeLiveSync(() => {});
    expect(() => emitLiveSync("permission", true)).not.toThrow();
    expect(() => unsub()).not.toThrow();
  });
});
