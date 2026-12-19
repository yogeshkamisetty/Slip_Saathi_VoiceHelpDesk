import { describe, expect, it } from "vitest";
import {
  canFinishOpenAccount,
  createInitialState,
  getAccountDigits,
  sumNotesValue,
  transition,
  type MachineEvent,
  type MachineState,
} from "./machine";

function runEvents(initial: MachineState, events: MachineEvent[]) {
  let state = initial;
  const allEffects = [];
  for (const event of events) {
    const res = transition(state, event);
    state = res.state;
    allEffects.push(...res.effects);
  }
  return { state, effects: allEffects };
}

describe("src/logic/machine", () => {
  it("completes a full deposit flow including group undo, summary redo of single step, print, and token", () => {
    let { state } = runEvents(createInitialState(), [
      { type: "START" },
      { type: "SPEECH", input: "हिन्दी" },
      { type: "SPEECH", input: "mujhe paise jama karne hain" },
    ]);
    expect(state.lang).toBe("hi");
    expect(state.flowType).toBe("deposit");
    expect(state.step).toBe("account");

    // Enter two groups, undo only the second with "no", then complete to 12 digits
    ({ state } = runEvents(state, [
      { type: "SPEECH", input: "1234" },
      { type: "SPEECH", input: "9999" },
      { type: "SPEECH", input: "नहीं" },
    ]));
    expect(getAccountDigits(state)).toBe("1234");
    expect(state.step).toBe("account");

    ({ state } = runEvents(state, [{ type: "SPEECH", input: "5678 4521" }]));
    expect(getAccountDigits(state)).toBe("123456784521");
    expect(state.step).toBe("name");

    // Name -> Amount -> Notes -> Summary
    ({ state } = runEvents(state, [
      { type: "SPEECH", input: "Savitri Devi" },
      { type: "SPEECH", input: "हाँ" },
      { type: "SPEECH", input: "dhai hazaar" },
      { type: "SPEECH", input: "हाँ सही है" },
    ]));
    expect(state.amount).toBe(2500);
    expect(state.step).toBe("notes");

    // Reject ₹2000 note first, then enter valid ₹500 x 5 = 2500
    ({ state } = runEvents(state, [{ type: "SPEECH", input: "2000 ka ek note" }]));
    expect(state.errorKey).toBe("notes.reject2000");
    expect(state.step).toBe("notes");

    ({ state } = runEvents(state, [{ type: "SPEECH", input: "paanch sau ke paanch" }]));
    expect(state.step).toBe("summary");

    // Summary "no" -> redo ONLY name -> returns directly to summary
    ({ state } = runEvents(state, [{ type: "SPEECH", input: "नहीं" }]));
    expect(state.step).toBe("changeSelect");

    ({ state } = runEvents(state, [
      { type: "SELECT_CHANGE_FIELD", field: "name" },
      { type: "SPEECH", input: "Savitri Kumari" },
      { type: "YES" },
    ]));
    expect(state.step).toBe("summary");
    expect(state.name).toBe("SAVITRI KUMARI");

    // Print -> Print failed returns to summary without scrubbing data
    const printed = transition(state, { type: "SUMMARY_PRINT" });
    expect(printed.state.step).toBe("print");
    expect(printed.effects.some((e) => e.type === "PRINT_SLIP")).toBe(true);
    expect(printed.effects.some((e) => e.type === "CREATE_TICKET")).toBe(true);

    const printFailed = transition(printed.state, { type: "PRINT_FAILED" });
    expect(printFailed.state.step).toBe("summary");
    expect(printFailed.state.name).toBe("SAVITRI KUMARI");
    expect(printFailed.effects).toEqual([]);

    const tokenDone = transition(printed.state, {
      type: "PRINT_COMPLETED",
      token: "A-001",
    });
    expect(tokenDone.state.step).toBe("token");
    expect(tokenDone.state.token).toBe("A-001");
    // Customer PII is scrubbed immediately upon print completion
    expect(getAccountDigits(tokenDone.state)).toBe("");
    expect(tokenDone.state.name).toBe("");
    expect(tokenDone.state.amount).toBe(0);

    const restarted = transition(tokenDone.state, { type: "RESTART" });
    expect(restarted.state.step).toBe("start");
    expect(getAccountDigits(restarted.state)).toBe("");
  });

  it("completes a full withdrawal flow (skipping notes and confirming >200000 twice)", () => {
    const initial = createInitialState({
      bankName: "Grameen Sahakari Bank (Demo)",
      branchName: "Rampur",
      branchCode: "GSB-0142",
      accountLength: null,
    });

    let { state } = runEvents(initial, [
      { type: "START" },
      { type: "SELECT_LANGUAGE", lang: "en" },
      { type: "SPEECH", input: "withdraw money" },
      { type: "SPEECH", input: "12345678" },
    ]);
    expect(canFinishOpenAccount(state)).toBe(false);

    // Once 9+ digits are entered when setting is empty, Done becomes available
    ({ state } = runEvents(state, [{ type: "SPEECH", input: "9" }]));
    expect(canFinishOpenAccount(state)).toBe(true);

    ({ state } = runEvents(state, [
      { type: "ACCOUNT_DONE" },
      { type: "SPEECH", input: "Ramesh Kumar" },
      { type: "YES" },
      { type: "SPEECH", input: "three lakh" },
    ]));
    expect(state.pendingAmount).toBe(300000);
    expect(state.amountConfirmationsRemaining).toBe(2);

    // First yes -> still on amount for second confirmation
    ({ state } = runEvents(state, [{ type: "YES" }]));
    expect(state.step).toBe("amount");
    expect(state.promptKey).toBe("amount.confirmHigh");

    // Second yes -> skips notes and goes directly to summary
    ({ state } = runEvents(state, [{ type: "YES" }]));
    expect(state.step).toBe("summary");
    expect(state.amount).toBe(300000);

    const printRes = transition(state, { type: "YES" });
    expect(printRes.state.step).toBe("print");
  });

  it('handles notes mismatch (12500 with "twenty 500 notes") and resolution buttons', () => {
    let { state } = runEvents(createInitialState(), [
      { type: "START" },
      { type: "SELECT_LANGUAGE", lang: "en" },
      { type: "CHOOSE_PURPOSE", choice: "deposit" },
      { type: "SPEECH", input: "123456784521" },
      { type: "SPEECH", input: "Lakshmi" },
      { type: "YES" },
      { type: "SET_AMOUNT", amount: 12500 },
      { type: "YES" },
    ]);
    expect(state.step).toBe("notes");
    expect(state.amount).toBe(12500);

    // "twenty 500 notes" = 10,000 (< 12,500 -> stays on notes asking for remaining ₹2,500)
    ({ state } = runEvents(state, [{ type: "SPEECH", input: "twenty 500 notes" }]));
    expect(sumNotesValue(state.notes)).toBe(10000);
    expect(state.step).toBe("notes");
    expect(state.promptKey).toBe("notes.more");

    // Attempting to finish at 10,000 (!== 12,500) triggers notes.mismatch
    const earlyDone = transition(state, { type: "NOTES_DONE" });
    expect(earlyDone.state.notesMismatch).toBe(true);
    expect(earlyDone.state.promptKey).toBe("notes.mismatch");

    // Adding ten more 500 notes (15,000 > 12,500) passes the amount and also triggers notes.mismatch
    const passed = transition(state, {
      type: "SPEECH",
      input: "ten 500 notes",
    });
    expect(sumNotesValue(passed.state.notes)).toBe(15000);
    expect(passed.state.notesMismatch).toBe(true);
    expect(passed.state.promptKey).toBe("notes.mismatch");

    // Option 1: NOTES_USE_TOTAL updates amount to 15,000 and proceeds to summary
    const acceptedTotal = transition(passed.state, { type: "NOTES_USE_TOTAL" });
    expect(acceptedTotal.state.step).toBe("summary");
    expect(acceptedTotal.state.amount).toBe(15000);

    // Option 2: NOTES_RESET clears notes and stays in notes
    const resetRes = transition(passed.state, { type: "NOTES_RESET" });
    expect(resetRes.state.step).toBe("notes");
    expect(sumNotesValue(resetRes.state.notes)).toBe(0);
    expect(resetRes.state.notesMismatch).toBe(false);
  });

  it("warns on idle at 45s, clears all customer data at 60s, and ignores sensitive utterances", () => {
    let { state } = runEvents(createInitialState(), [
      { type: "START" },
      { type: "SELECT_LANGUAGE", lang: "en" },
      { type: "CHOOSE_PURPOSE", choice: "deposit" },
      { type: "SPEECH", input: "1234" },
    ]);
    expect(getAccountDigits(state)).toBe("1234");

    // Sensitive word -> SafetyBanner alert and digits remain unchanged
    const pinAttempt = transition(state, {
      type: "SPEECH",
      input: "my pin is 9988",
    });
    expect(pinAttempt.state.safetyAlert).toBe(true);
    expect(getAccountDigits(pinAttempt.state)).toBe("1234");

    // 45 seconds idle -> warning spoken, data still intact
    const warnRes = transition(pinAttempt.state, {
      type: "IDLE_TICK",
      elapsedSeconds: 45,
    });
    expect(warnRes.state.idleWarning).toBe(true);
    expect(warnRes.state.step).toBe("account");
    expect(warnRes.effects.some((e) => e.type === "SPEAK" && e.key === "idle.warning")).toBe(true);

    // 60 seconds idle -> clears all session state back to start and records abandoned metric
    const clearRes = transition(warnRes.state, {
      type: "IDLE_TICK",
      elapsedSeconds: 60,
    });
    expect(clearRes.state.step).toBe("start");
    expect(getAccountDigits(clearRes.state)).toBe("");
    expect(clearRes.state.idleWarning).toBe(false);
    expect(
      clearRes.effects.some((e) => e.type === "RECORD_METRIC" && e.event === "abandoned"),
    ).toBe(true);
  });

  it("clears account digits with account.wrongLength when exceeding configured length, and tracks 2 failures", () => {
    let { state } = runEvents(createInitialState(), [
      { type: "START" },
      { type: "SELECT_LANGUAGE", lang: "en" },
      { type: "CHOOSE_PURPOSE", choice: "deposit" },
      { type: "SPEECH", input: "1234567890123" },
    ]);
    expect(state.promptKey).toBe("account.wrongLength");
    expect(getAccountDigits(state)).toBe("");

    // Two consecutive unrecognized utterances -> failures >= 2 (triggers fallback UI)
    ({ state } = runEvents(state, [
      { type: "SPEECH", input: "hello world" },
      { type: "SPEECH", input: "random words" },
    ]));
    expect(state.failures).toBeGreaterThanOrEqual(2);
  });

  it("handles passbook.found confirmation, passbook error return to account, and assistance help category", () => {
    let { state, effects } = runEvents(createInitialState(), [
      { type: "START" },
      { type: "SELECT_LANGUAGE", lang: "en" },
      { type: "CHOOSE_PURPOSE", choice: "deposit" },
      { type: "OPEN_PASSBOOK" },
      { type: "PASSBOOK_ERROR", errorKey: "passbook.unreadable" },
    ]);
    // Error keeps user on passbook screen so PassbookCapture error frame & retry remain visible
    expect(state.step).toBe("passbook");
    expect(state.passbookErrorKey).toBe("passbook.unreadable");
    expect(state.errorKey).toBe("passbook.unreadable");
    expect(effects.some((e) => e.type === "SPEAK" && e.key === "passbook.unreadable")).toBe(true);

    // Re-open passbook -> scan succeeds -> passbook.found -> yes -> sets fromPassbook & goes to amount
    ({ state } = runEvents(state, [
      { type: "OPEN_PASSBOOK" },
      {
        type: "PASSBOOK_RESULT",
        accountNumber: "50123456789",
        name: "LAKSHMI DEVI",
      },
    ]));
    expect(state.step).toBe("passbookConfirm");
    expect(state.promptKey).toBe("passbook.found");
    expect(state.promptParams).toEqual({ name: "LAKSHMI DEVI", last4: "6789" });

    ({ state } = runEvents(state, [{ type: "YES" }]));
    expect(state.step).toBe("amount");
    expect(state.fromPassbook).toBe(true);
    expect(getAccountDigits(state)).toBe("50123456789");
    expect(state.name).toBe("LAKSHMI DEVI");

    // Call staff -> creates help ticket with category "assistance"
    const staffCall = transition(state, { type: "CALL_STAFF" });
    const createTicketEffect = staffCall.effects.find((e) => e.type === "CREATE_TICKET");
    expect(createTicketEffect).toBeDefined();
    if (createTicketEffect?.type === "CREATE_TICKET") {
      expect(createTicketEffect.payload.type).toBe("help");
      expect(createTicketEffect.payload.helpCategory).toBe("assistance");
      expect(createTicketEffect.payload.maskedAccount).toBe("XXXX XXXX 6789");
    }
  });

  it("completes Fixed Deposit (FD) flow including tenure selection, summary edit, and print", () => {
    let { state } = runEvents(createInitialState(), [
      { type: "START" },
      { type: "SELECT_LANGUAGE", lang: "te" },
      { type: "SPEECH", input: "ఫిక్స్డ్ డిపాజిట్" },
    ]);
    expect(state.flowType).toBe("fd");
    expect(state.step).toBe("account");

    ({ state } = runEvents(state, [
      { type: "SPEECH", input: "123456784521" },
      { type: "SPEECH", input: "K. Lakshmamma" },
      { type: "YES" },
      { type: "SET_AMOUNT", amount: 50000 },
      { type: "YES" },
    ]));
    expect(state.step).toBe("fdTenure");

    ({ state } = runEvents(state, [{ type: "SPEECH", input: "2 సంవత్సరాలు" }]));
    expect(state.step).toBe("summary");
    expect(state.fdTenure).toBe("2 Years");

    const printed = transition(state, { type: "SUMMARY_PRINT" });
    expect(printed.state.step).toBe("print");
    const slipEffect = printed.effects.find((e) => e.type === "PRINT_SLIP");
    expect(slipEffect?.type).toBe("PRINT_SLIP");
    if (slipEffect?.type === "PRINT_SLIP") {
      expect(slipEffect.slip.type).toBe("fd");
      expect(slipEffect.slip.fdTenure).toBe("2 Years");
    }
  });

  it("completes Address Change flow without storing raw address on the server ticket", () => {
    let { state } = runEvents(createInitialState(), [
      { type: "START" },
      { type: "SELECT_LANGUAGE", lang: "en" },
      { type: "SPEECH", input: "change address" },
      { type: "SPEECH", input: "123456784521" },
      { type: "SPEECH", input: "Savitri Devi" },
      { type: "YES" },
    ]);
    expect(state.flowType).toBe("address");
    expect(state.step).toBe("address");

    ({ state } = runEvents(state, [
      { type: "SPEECH", input: "14-2 Gandhi Nagar, PIN code 521230" },
      { type: "YES" },
    ]));
    expect(state.safetyAlert).toBe(false);
    expect(state.step).toBe("summary");
    expect(state.newAddress).toBe("14-2 GANDHI NAGAR, PIN CODE 521230");

    const printed = transition(state, { type: "SUMMARY_PRINT" });
    const slipEffect = printed.effects.find((e) => e.type === "PRINT_SLIP");
    const ticketEffect = printed.effects.find((e) => e.type === "CREATE_TICKET");
    if (slipEffect?.type === "PRINT_SLIP") {
      expect(slipEffect.slip.type).toBe("address");
      expect(slipEffect.slip.newAddress).toBe("14-2 GANDHI NAGAR, PIN CODE 521230");
    }
    if (ticketEffect?.type === "CREATE_TICKET") {
      expect(ticketEffect.payload.type).toBe("address");
      expect(ticketEffect.payload.amount).toBeUndefined();
      expect(ticketEffect.payload.message).toBeUndefined();
    }
  });

  it("skips account & name re-entry after Existing Customer Lookup (SET_LOOKUP_ACCOUNT)", () => {
    let { state } = runEvents(createInitialState(), [
      { type: "START" },
      { type: "SELECT_LANGUAGE", lang: "te" },
      {
        type: "SET_LOOKUP_ACCOUNT",
        maskedAccountLabel: "XXXX XXXX 4521",
        name: "S***** D***",
        branch: {
          bankName: "Grameen Sahakari Bank",
          branchName: "Rampur Sub-Office (Main)",
          branchCode: "GSB-0142",
          accountLength: 12,
        },
      },
      { type: "CHOOSE_PURPOSE", choice: "withdraw" },
    ]);
    expect(state.step).toBe("amount");
    expect(state.fromLookup).toBe(true);
    expect(state.name).toBe("S***** D***");
  });
});
