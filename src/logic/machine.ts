import type { BranchSettings, FlowType, Lang, Notes, SlipData } from "../types";
import {
  contains2000Note,
  isSensitive,
  normalizeText,
  parseAmount,
  parseCommand,
  parseDigits,
  parseFdTenure,
  parseLanguage,
  parseNotes,
  parsePurpose,
  parseYesNo,
  tokenize,
  type RecognizerInput,
} from "./parser";
import { formatINR, rupeesInWords } from "./words";

export type MachineStep =
  | "start"
  | "language"
  | "purpose"
  | "helpProblem"
  | "helpConfirm"
  | "account"
  | "passbook"
  | "passbookConfirm"
  | "name"
  | "amount"
  | "notes"
  | "fdTenure"
  | "address"
  | "summary"
  | "changeSelect"
  | "print"
  | "token";

export type EditableStep = "account" | "name" | "amount" | "notes" | "fdTenure" | "address";

export interface PendingPassbookInfo {
  accountNumber: string;
  name: string;
}

export interface MachineState {
  step: MachineStep;
  lang: Lang;
  branch: BranchSettings;
  flowType: FlowType;
  helpCategory: string;
  helpMessage: string;
  accountGroups: string[];
  fromPassbook: boolean;
  fromLookup: boolean;
  passbookBusy: boolean;
  passbookErrorKey?: string;
  pendingPassbook: PendingPassbookInfo | null;
  pendingName: string;
  name: string;
  pendingAmount: number | null;
  amountConfirmationsRemaining: number;
  amount: number;
  amountWords: string;
  notes: Notes;
  notesMismatch: boolean;
  fdTenure: string;
  pendingAddress: string;
  newAddress: string;
  returnToSummary: boolean;
  token: string;
  promptKey: string;
  promptParams?: Record<string, string | number>;
  errorKey?: string;
  safetyAlert: boolean;
  idleWarning: boolean;
  failures: number;
  totalRetries: number;
  transcript: string;
}

export type MachineEvent =
  | { type: "START" }
  | { type: "SPEECH"; input: RecognizerInput }
  | { type: "SELECT_LANGUAGE"; lang: Lang }
  | { type: "CHOOSE_PURPOSE"; choice: "deposit" | "withdraw" | "fd" | "address" | "other" }
  | { type: "YES" }
  | { type: "NO" }
  | { type: "BACK" }
  | { type: "REPEAT" }
  | { type: "CALL_STAFF" }
  | { type: "RESTART" }
  | { type: "KEYPAD_DIGIT"; digit: string }
  | { type: "KEYPAD_DELETE" }
  | { type: "ACCOUNT_DONE" }
  | { type: "OPEN_PASSBOOK" }
  | { type: "CANCEL_PASSBOOK" }
  | { type: "PASSBOOK_BUSY" }
  | { type: "PASSBOOK_RESULT"; accountNumber: string; name?: string }
  | { type: "PASSBOOK_ERROR"; errorKey?: string }
  | { type: "SET_AMOUNT"; amount: number }
  | { type: "SET_FD_TENURE"; tenure: string }
  | { type: "SET_ADDRESS"; address: string }
  | { type: "SET_LOOKUP_ACCOUNT"; maskedAccountLabel: string; name: string; branch: BranchSettings; lang?: Lang }
  | { type: "NOTES_CHANGE"; notes: Notes }
  | { type: "NOTES_DONE" }
  | { type: "NOTES_RESET" }
  | { type: "NOTES_USE_TOTAL" }
  | { type: "SUMMARY_PRINT" }
  | { type: "SUMMARY_CHANGE" }
  | { type: "SELECT_CHANGE_FIELD"; field: EditableStep }
  | { type: "PRINT_COMPLETED"; token?: string }
  | { type: "PRINT_FAILED" }
  | { type: "TICKET_CREATED"; token: string }
  | { type: "UPDATE_SETTINGS"; settings: BranchSettings }
  | { type: "IDLE_WARN" }
  | { type: "IDLE_CLEAR" }
  | { type: "IDLE_TICK"; elapsedSeconds: number };

export type MachineEffect =
  | {
      type: "SPEAK";
      key: string;
      params?: Record<string, string | number>;
      lang: Lang;
    }
  | {
      type: "CREATE_TICKET";
      payload: {
        branchCode: string;
        type: FlowType | "help";
        helpCategory?: string;
        message?: string;
        maskedAccount?: string;
        rawAccountNumber?: string;
        name?: string;
        amount?: number;
        lang: Lang;
      };
    }
  | { type: "PRINT_SLIP"; slip: SlipData }
  | {
      type: "RECORD_METRIC";
      event: "completed" | "abandoned" | "staff_called";
      lang: Lang;
      retries: number;
      usedPassbook: boolean;
    };

export interface TransitionResult {
  state: MachineState;
  effects: MachineEffect[];
}

export const IDLE_WARN_SECONDS = 45;
export const IDLE_CLEAR_SECONDS = 60;
export const HIGH_VALUE_THRESHOLD = 200_000;
export const MIN_OPEN_ACCOUNT_DIGITS = 9;

export const BRANCH_SETTINGS_STORAGE_KEY = "slip-saathi.branch-settings";
export const DEFAULT_BRANCH_SETTINGS: BranchSettings = {
  bankName: "Grameen Sahakari Bank (Demo)",
  branchName: "Rampur Mandal Branch",
  branchCode: "GSB-0142",
  accountLength: 12,
};

export function sumNotesValue(notes: Notes): number {
  return Object.entries(notes).reduce(
    (sum, [denom, count]) => sum + Number(denom) * (count ?? 0),
    0,
  );
}

export function getAccountDigits(state: MachineState): string {
  return state.accountGroups.join("");
}

export function canFinishOpenAccount(state: MachineState): boolean {
  const digits = getAccountDigits(state);
  if (state.branch.accountLength !== null) {
    return digits.length === state.branch.accountLength;
  }
  return digits.length >= MIN_OPEN_ACCOUNT_DIGITS;
}

function maskAccountForTicket(accountNumber: string): string {
  const clean = accountNumber.replace(/\s+/g, "");
  if (clean.length <= 4) return clean;
  return `XXXX XXXX ${clean.slice(-4)}`;
}

export function buildSlipFromState(
  state: MachineState,
  dateStr: string = new Date().toLocaleDateString("en-GB"),
): SlipData {
  return {
    type: state.flowType,
    bankName: state.branch.bankName,
    branchName: state.branch.branchName,
    branchCode: state.branch.branchCode,
    date: dateStr,
    accountNumber: getAccountDigits(state),
    name: state.name,
    amount: state.amount,
    amountWords: state.amountWords || (state.amount > 0 ? rupeesInWords(state.amount) : ""),
    notes: state.flowType === "deposit" ? state.notes : undefined,
    fdTenure: state.flowType === "fd" ? state.fdTenure || undefined : undefined,
    newAddress: state.flowType === "address" ? state.newAddress || undefined : undefined,
    token: state.token || undefined,
    fromPassbook: state.fromPassbook,
  };
}

export function createInitialState(
  branch: BranchSettings = DEFAULT_BRANCH_SETTINGS,
  lang: Lang = "en",
): MachineState {
  return {
    step: "start",
    lang,
    branch,
    flowType: "deposit",
    helpCategory: "other",
    helpMessage: "",
    accountGroups: [],
    fromPassbook: false,
    fromLookup: false,
    passbookBusy: false,
    passbookErrorKey: undefined,
    pendingPassbook: null,
    pendingName: "",
    name: "",
    pendingAmount: null,
    amountConfirmationsRemaining: 0,
    amount: 0,
    amountWords: "",
    notes: {},
    notesMismatch: false,
    fdTenure: "",
    pendingAddress: "",
    newAddress: "",
    returnToSummary: false,
    token: "",
    promptKey: "start.welcome",
    promptParams: undefined,
    errorKey: undefined,
    safetyAlert: false,
    idleWarning: false,
    failures: 0,
    totalRetries: 0,
    transcript: "",
  };
}

function speakEffect(
  lang: Lang,
  key: string,
  params?: Record<string, string | number>,
): MachineEffect {
  return { type: "SPEAK", key, params, lang };
}

function goToStep(
  state: MachineState,
  step: MachineStep,
  promptKey: string,
  promptParams?: Record<string, string | number>,
): TransitionResult {
  const nextState: MachineState = {
    ...state,
    step,
    promptKey,
    promptParams,
    errorKey: undefined,
    failures: 0,
  };
  return {
    state: nextState,
    effects: [speakEffect(nextState.lang, promptKey, promptParams)],
  };
}

function recordFailure(
  state: MachineState,
  errorKey: string = "error.didNotUnderstand",
): TransitionResult {
  const failures = state.failures + 1;
  const nextState: MachineState = {
    ...state,
    failures,
    totalRetries: state.totalRetries + 1,
    errorKey,
  };
  return {
    state: nextState,
    effects: [speakEffect(nextState.lang, errorKey)],
  };
}

function firstUtteranceText(input: RecognizerInput): string {
  return (Array.isArray(input) ? (input[0] ?? "") : input).trim();
}

function detectChangeField(input: RecognizerInput, lang: Lang): EditableStep | null {
  const candidates = Array.isArray(input) ? input.slice(0, 3) : [input];
  const accountWords = new Set([
    "account",
    "khata",
    "खाता",
    "ఖాతా",
    "கணக்கு",
    "number",
    "नंबर",
    "సంఖ్య",
    "எண்",
  ]);
  const nameWords = new Set(["name", "naam", "नाम", "పేరు", "peru", "பெயர்", "peyar"]);
  const amountWords = new Set([
    "amount",
    "rashi",
    "राशि",
    "पैसा",
    "पैसे",
    "paise",
    "మొత్తం",
    "డబ్బు",
    "தொகை",
    "பணம்",
  ]);
  const notesWords = new Set(["note", "notes", "नोट", "నోట్లు", "నోటు", "நோட்டு", "பணத்தாள்", "பணத்தாள்கள்"]);
  const tenureWords = new Set([
    "tenure",
    "period",
    "duration",
    "year",
    "years",
    "month",
    "months",
    "अवधि",
    "समय",
    "साल",
    "కాలపరిమితి",
    "సంవత్సరం",
    "సంవత్సరాలు",
  ]);
  const addressWords = new Set([
    "address",
    "पता",
    "एड्रेस",
    "చిరునామా",
    "అడ్రస్",
    "முகவரி",
  ]);

  for (const raw of candidates) {
    const toks = tokenize(raw);
    if (toks.some((t) => notesWords.has(t))) return "notes";
    if (toks.some((t) => tenureWords.has(t))) return "fdTenure";
    if (toks.some((t) => addressWords.has(t))) return "address";
    if (toks.some((t) => amountWords.has(t))) return "amount";
    if (toks.some((t) => nameWords.has(t))) return "name";
    if (toks.some((t) => accountWords.has(t))) return "account";
  }
  void lang;
  return null;
}

function stepBack(state: MachineState): TransitionResult {
  if (state.returnToSummary) {
    return goToStep({ ...state, returnToSummary: false }, "summary", "summary.ask");
  }

  switch (state.step) {
    case "language":
      return { state: createInitialState(state.branch, state.lang), effects: [] };
    case "purpose":
      return goToStep(state, "language", "language.ask");
    case "helpProblem":
      return goToStep(state, "purpose", "purpose.ask");
    case "helpConfirm":
      return goToStep({ ...state, helpMessage: "" }, "helpProblem", "help.askProblem");
    case "account":
      return goToStep(state, "purpose", "purpose.ask");
    case "passbook":
      return goToStep(
        { ...state, passbookBusy: false, passbookErrorKey: undefined, pendingPassbook: null },
        "account",
        "account.ask",
      );
    case "passbookConfirm":
      return goToStep({ ...state, pendingPassbook: null }, "account", "account.ask");
    case "name":
      if (state.pendingName) {
        return goToStep({ ...state, pendingName: "" }, "name", "name.ask");
      }
      return goToStep(state, "account", "account.ask");
    case "amount":
      if (state.pendingAmount !== null) {
        return goToStep(
          { ...state, pendingAmount: null, amountConfirmationsRemaining: 0 },
          "amount",
          "amount.ask",
        );
      }
      return state.fromLookup
        ? goToStep(state, "purpose", "purpose.ask")
        : goToStep(state, "name", "name.ask");
    case "notes":
      return goToStep({ ...state, notesMismatch: false }, "amount", "amount.ask");
    case "fdTenure":
      return goToStep(state, "amount", "amount.ask");
    case "address":
      if (state.pendingAddress) {
        return goToStep({ ...state, pendingAddress: "" }, "address", "address.ask");
      }
      return state.fromLookup
        ? goToStep(state, "purpose", "purpose.ask")
        : goToStep(state, "name", "name.ask");
    case "summary":
      if (state.flowType === "deposit") {
        return goToStep(state, "notes", "notes.ask");
      }
      if (state.flowType === "fd") {
        return goToStep(state, "fdTenure", "fdTenure.ask");
      }
      if (state.flowType === "address") {
        return goToStep(state, "address", "address.ask");
      }
      return goToStep(state, "amount", "amount.ask");
    case "changeSelect":
      return goToStep(state, "summary", "summary.ask");
    default:
      return { state, effects: [] };
  }
}

function createHelpTicketTransition(
  state: MachineState,
  categoryOverride?: string,
  defaultMessage?: string,
): TransitionResult {
  const nextState: MachineState = {
    ...state,
    step: "token",
    token: state.token,
    promptKey: "token.staffCalled",
    errorKey: undefined,
    failures: 0,
  };
  const accountDigits = getAccountDigits(state);
  return {
    state: nextState,
    effects: [
      {
        type: "CREATE_TICKET",
        payload: {
          branchCode: state.branch.branchCode,
          type: "help",
          helpCategory: categoryOverride ?? (state.helpCategory || "assistance"),
          message: state.helpMessage || defaultMessage || "Customer requested staff assistance",
          maskedAccount: accountDigits ? maskAccountForTicket(accountDigits) : undefined,
          name: state.name || undefined,
          lang: state.lang,
        },
      },
      {
        type: "RECORD_METRIC",
        event: "staff_called",
        lang: state.lang,
        retries: state.totalRetries,
        usedPassbook: state.fromPassbook,
      },
    ],
  };
}

function finishAccountStep(state: MachineState): TransitionResult {
  if (state.returnToSummary) {
    return goToStep({ ...state, returnToSummary: false }, "summary", "summary.ask");
  }
  if (state.pendingName) {
    return goToStep(state, "name", "name.confirm", { name: state.pendingName });
  }
  return goToStep(state, "name", "name.ask");
}

function evaluateAccountGroups(
  state: MachineState,
  nextGroups: string[],
  lastAddedGroup: string,
): TransitionResult {
  const allDigits = nextGroups.join("");
  const expectedLen = state.branch.accountLength;

  if (expectedLen !== null && allDigits.length > expectedLen) {
    const clearedState: MachineState = {
      ...state,
      accountGroups: [],
      promptKey: "account.wrongLength",
      promptParams: { length: expectedLen },
      errorKey: "account.wrongLength",
      failures: state.failures + 1,
      totalRetries: state.totalRetries + 1,
    };
    return {
      state: clearedState,
      effects: [speakEffect(state.lang, "account.wrongLength", { length: expectedLen })],
    };
  }

  const updatedState: MachineState = {
    ...state,
    accountGroups: nextGroups,
    errorKey: undefined,
    failures: 0,
  };

  if (expectedLen !== null && allDigits.length === expectedLen) {
    return finishAccountStep(updatedState);
  }

  const spacedReadback = lastAddedGroup.split("").join(" ");
  const nextPromptKey = "account.readback";
  const nextParams = { digits: spacedReadback, count: allDigits.length };

  return {
    state: {
      ...updatedState,
      promptKey: nextPromptKey,
      promptParams: nextParams,
    },
    effects: [speakEffect(state.lang, nextPromptKey, nextParams)],
  };
}

function evaluateNotesProgress(state: MachineState, nextNotes: Notes): TransitionResult {
  const notesTotal = sumNotesValue(nextNotes);
  const updatedBase: MachineState = {
    ...state,
    notes: nextNotes,
    errorKey: undefined,
    failures: 0,
  };

  if (notesTotal === state.amount && state.amount > 0) {
    return goToStep(
      {
        ...updatedBase,
        notesMismatch: false,
        returnToSummary: false,
      },
      "summary",
      "summary.ask",
    );
  }

  if (notesTotal > state.amount) {
    const params = {
      total: formatINR(notesTotal),
      amount: formatINR(state.amount),
    };
    const mismatchState: MachineState = {
      ...updatedBase,
      notesMismatch: true,
      promptKey: "notes.mismatch",
      promptParams: params,
      errorKey: "notes.mismatch",
    };
    return {
      state: mismatchState,
      effects: [speakEffect(state.lang, "notes.mismatch", params)],
    };
  }

  const remaining = state.amount - notesTotal;
  const params = {
    total: formatINR(notesTotal),
    amount: formatINR(remaining),
  };
  return {
    state: {
      ...updatedBase,
      notesMismatch: false,
      promptKey: "notes.more",
      promptParams: params,
    },
    effects: [speakEffect(state.lang, "notes.more", params)],
  };
}

function startPrintTransition(state: MachineState): TransitionResult {
  const slip = buildSlipFromState(state);
  const printingState: MachineState = {
    ...state,
    step: "print",
    promptKey: "print.inProgress",
    errorKey: undefined,
    failures: 0,
  };
  const ticketPayload = {
    branchCode: state.branch.branchCode,
    type: state.flowType,
    maskedAccount: maskAccountForTicket(slip.accountNumber),
    rawAccountNumber: slip.accountNumber.replace(/\D/g, "") || undefined,
    name: slip.name,
    ...(state.flowType !== "address" ? { amount: slip.amount } : {}),
    ...(state.flowType === "fd" && slip.fdTenure
      ? { helpCategory: slip.fdTenure, message: `FD Tenure: ${slip.fdTenure}` }
      : {}),
    lang: state.lang,
  };
  return {
    state: printingState,
    effects: [
      {
        type: "CREATE_TICKET",
        payload: ticketPayload,
      },
      {
        type: "RECORD_METRIC",
        event: "completed",
        lang: state.lang,
        retries: state.totalRetries,
        usedPassbook: state.fromPassbook,
      },
      { type: "PRINT_SLIP", slip },
    ],
  };
}

export function transition(currentState: MachineState, event: MachineEvent): TransitionResult {
  // Handle idle timers first before resetting idleWarning
  if (event.type === "IDLE_WARN") {
    if (currentState.step === "start") {
      return { state: currentState, effects: [] };
    }
    return {
      state: { ...currentState, idleWarning: true },
      effects: [speakEffect(currentState.lang, "idle.warning")],
    };
  }

  if (event.type === "IDLE_CLEAR") {
    const effects: MachineEffect[] =
      currentState.step !== "start" && currentState.step !== "token"
        ? [
            {
              type: "RECORD_METRIC",
              event: "abandoned",
              lang: currentState.lang,
              retries: currentState.totalRetries,
              usedPassbook: currentState.fromPassbook,
            },
          ]
        : [];
    return {
      state: createInitialState(currentState.branch, currentState.lang),
      effects,
    };
  }

  if (event.type === "IDLE_TICK") {
    if (currentState.step === "start") {
      return { state: currentState, effects: [] };
    }
    if (event.elapsedSeconds >= IDLE_CLEAR_SECONDS) {
      return transition(currentState, { type: "IDLE_CLEAR" });
    }
    if (event.elapsedSeconds >= IDLE_WARN_SECONDS && !currentState.idleWarning) {
      return transition(currentState, { type: "IDLE_WARN" });
    }
    return { state: currentState, effects: [] };
  }

  // Any active user interaction clears idleWarning
  const state: MachineState = currentState.idleWarning
    ? { ...currentState, idleWarning: false }
    : currentState;

  if (event.type === "UPDATE_SETTINGS") {
    return {
      state: { ...state, branch: event.settings },
      effects: [],
    };
  }

  if (event.type === "SET_LOOKUP_ACCOUNT") {
    const cleanDigits = event.maskedAccountLabel.replace(/[^0-9X]/gi, "");
    const nextLang = event.lang ?? state.lang;
    return {
      state: {
        ...state,
        lang: nextLang,
        branch: event.branch,
        accountGroups: cleanDigits ? [cleanDigits] : [],
        name: event.name.trim().toUpperCase(),
        pendingName: "",
        fromLookup: true,
        errorKey: undefined,
      },
      effects: [],
    };
  }

  if (event.type === "RESTART") {
    return {
      state: createInitialState(state.branch, state.lang),
      effects: [],
    };
  }

  if (event.type === "BACK") {
    return stepBack(state);
  }

  if (event.type === "REPEAT") {
    return {
      state,
      effects: [speakEffect(state.lang, state.promptKey, state.promptParams)],
    };
  }

  if (event.type === "CALL_STAFF") {
    return createHelpTicketTransition(state, "assistance", "Call staff pressed");
  }

  if (event.type === "START") {
    const fresh = createInitialState(state.branch, state.lang);
    return goToStep(fresh, "language", "language.ask");
  }

  if (event.type === "TICKET_CREATED") {
    const tokenParams = { token: event.token };
    return {
      state: { ...state, token: event.token, promptParams: tokenParams },
      effects:
        state.step === "token" ? [speakEffect(state.lang, state.promptKey, tokenParams)] : [],
    };
  }

  if (event.type === "PRINT_COMPLETED") {
    const assignedToken = (event.token ?? "").trim();
    // Clear ALL customer PII after printing; retain only token, branch, and lang
    const scrubbed: MachineState = {
      ...createInitialState(state.branch, state.lang),
      step: "token",
      token: assignedToken,
      promptKey: assignedToken ? "token.done" : "token.noServerToken",
      promptParams: assignedToken ? { token: assignedToken } : undefined,
    };
    return {
      state: scrubbed,
      effects: [speakEffect(scrubbed.lang, scrubbed.promptKey, scrubbed.promptParams)],
    };
  }

  if (event.type === "PRINT_FAILED") {
    if (state.step !== "print") return { state, effects: [] };
    return {
      state: {
        ...state,
        step: "summary",
        promptKey: "summary.ask",
      },
      effects: [],
    };
  }

  // Global speech guards: 1) sensitive words -> SafetyBanner & ignore; 2) global commands
  if (event.type === "SPEECH") {
    const isPostalPin =
      state.step === "address" &&
      /pin ?code|पिन ?कोड|పిన్ ?కోడ్/i.test(firstUtteranceText(event.input));
    if (!isPostalPin && isSensitive(event.input, state.lang)) {
      return {
        state: {
          ...state,
          safetyAlert: true,
          errorKey: "safety.pinWarning",
          transcript: "",
        },
        effects: [speakEffect(state.lang, "safety.pinWarning")],
      };
    }

    const cmd = parseCommand(event.input, state.lang);
    if (cmd === "restart") {
      return {
        state: createInitialState(state.branch, state.lang),
        effects: [],
      };
    }
    if (cmd === "back") {
      return stepBack(state);
    }
    if (cmd === "repeat") {
      return {
        state,
        effects: [speakEffect(state.lang, state.promptKey, state.promptParams)],
      };
    }
    if (cmd === "staff") {
      return createHelpTicketTransition(state, "assistance", "Customer asked for staff by voice");
    }
  }

  // Step-specific transitions
  switch (state.step) {
    case "start": {
      if (event.type === "SPEECH") {
        const detectedLang = parseLanguage(event.input, state.lang);
        if (detectedLang && detectedLang !== "ta") {
          return goToStep(
            { ...state, lang: detectedLang, safetyAlert: false },
            "purpose",
            "purpose.ask",
          );
        }
        return goToStep({ ...state, safetyAlert: false }, "language", "language.ask");
      }
      return { state, effects: [] };
    }

    case "language": {
      if (event.type === "SELECT_LANGUAGE") {
        return goToStep(
          { ...state, lang: event.lang, safetyAlert: false },
          "purpose",
          "purpose.ask",
        );
      }
      if (event.type === "SPEECH") {
        const detected = parseLanguage(event.input, state.lang);
        if (detected && detected !== "ta") {
          return goToStep(
            {
              ...state,
              lang: detected,
              transcript: firstUtteranceText(event.input),
              safetyAlert: false,
            },
            "purpose",
            "purpose.ask",
          );
        }
        return recordFailure({
          ...state,
          transcript: firstUtteranceText(event.input),
        });
      }
      return { state, effects: [] };
    }

    case "purpose": {
      const enterService = (chosenFlow: FlowType, extraTranscript?: string): TransitionResult => {
        const nextBase: MachineState = {
          ...state,
          flowType: chosenFlow,
          fdTenure: "",
          pendingAddress: "",
          newAddress: "",
          ...(extraTranscript !== undefined ? { transcript: extraTranscript } : {}),
          safetyAlert: false,
        };
        if (nextBase.fromLookup && nextBase.name && getAccountDigits(nextBase).length > 0) {
          return chosenFlow === "address"
            ? goToStep(nextBase, "address", "address.ask")
            : goToStep(nextBase, "amount", "amount.ask");
        }
        return goToStep(nextBase, "account", "account.ask");
      };

      if (event.type === "CHOOSE_PURPOSE") {
        if (event.choice === "other") {
          return goToStep(
            { ...state, helpCategory: "other", safetyAlert: false },
            "helpProblem",
            "help.askProblem",
          );
        }
        return enterService(event.choice);
      }
      if (event.type === "SPEECH") {
        const transcript = firstUtteranceText(event.input);
        const purpose = parsePurpose(event.input, state.lang);
        if (
          purpose === "deposit" ||
          purpose === "withdraw" ||
          purpose === "fd" ||
          purpose === "address"
        ) {
          return enterService(purpose, transcript);
        }
        if (purpose && purpose.startsWith("help:")) {
          const category = purpose.slice("help:".length) || "other";
          return goToStep(
            { ...state, helpCategory: category, transcript, safetyAlert: false },
            "helpProblem",
            "help.askProblem",
          );
        }
        return recordFailure({ ...state, transcript });
      }
      return { state, effects: [] };
    }

    case "helpProblem": {
      if (event.type === "SPEECH") {
        const text = firstUtteranceText(event.input);
        if (!text) {
          return recordFailure(state);
        }
        return goToStep(
          { ...state, helpMessage: text, transcript: text, safetyAlert: false },
          "helpConfirm",
          "help.confirm",
          { message: text },
        );
      }
      return { state, effects: [] };
    }

    case "helpConfirm": {
      const decision =
        event.type === "YES"
          ? "yes"
          : event.type === "NO"
            ? "no"
            : event.type === "SPEECH"
              ? parseYesNo(event.input, state.lang)
              : null;

      if (decision === "yes") {
        return createHelpTicketTransition(state, state.helpCategory || "other");
      }
      if (decision === "no") {
        return goToStep({ ...state, helpMessage: "" }, "helpProblem", "help.askProblem");
      }
      if (event.type === "SPEECH") {
        return recordFailure({
          ...state,
          transcript: firstUtteranceText(event.input),
        });
      }
      return { state, effects: [] };
    }

    case "account": {
      if (event.type === "OPEN_PASSBOOK") {
        return goToStep(
          { ...state, passbookBusy: false, passbookErrorKey: undefined },
          "passbook",
          "passbook.ask",
        );
      }

      if (event.type === "KEYPAD_DIGIT") {
        const clean = event.digit.replace(/\D/g, "");
        if (!clean) return { state, effects: [] };
        return evaluateAccountGroups(state, [...state.accountGroups, clean], clean);
      }

      if (event.type === "KEYPAD_DELETE") {
        if (state.accountGroups.length === 0) return { state, effects: [] };
        const copy = [...state.accountGroups];
        const last = copy[copy.length - 1];
        if (last.length > 1) {
          copy[copy.length - 1] = last.slice(0, -1);
        } else {
          copy.pop();
        }
        return {
          state: { ...state, accountGroups: copy, errorKey: undefined },
          effects: [],
        };
      }

      if (event.type === "ACCOUNT_DONE") {
        if (canFinishOpenAccount(state)) {
          return finishAccountStep(state);
        }
        return recordFailure(state, "account.wrongLength");
      }

      if (event.type === "NO") {
        if (state.accountGroups.length === 0) return { state, effects: [] };
        const trimmed = state.accountGroups.slice(0, -1);
        return goToStep({ ...state, accountGroups: trimmed }, "account", "account.removedLast");
      }

      if (event.type === "SPEECH") {
        const transcript = firstUtteranceText(event.input);
        const digits = parseDigits(event.input, state.lang);
        if (digits.length > 0) {
          return evaluateAccountGroups(
            { ...state, transcript, safetyAlert: false },
            [...state.accountGroups, digits],
            digits,
          );
        }

        const yn = parseYesNo(event.input, state.lang);
        if (yn === "no" && state.accountGroups.length > 0) {
          const trimmed = state.accountGroups.slice(0, -1);
          return goToStep(
            { ...state, accountGroups: trimmed, transcript },
            "account",
            "account.removedLast",
          );
        }
        if (yn === "yes") {
          return canFinishOpenAccount(state)
            ? finishAccountStep({ ...state, transcript })
            : goToStep({ ...state, transcript }, "account", "account.ask");
        }

        return recordFailure({ ...state, transcript });
      }

      return { state, effects: [] };
    }

    case "passbook": {
      if (event.type === "CANCEL_PASSBOOK") {
        return goToStep(
          { ...state, passbookBusy: false, passbookErrorKey: undefined, pendingPassbook: null },
          "account",
          "account.ask",
        );
      }
      if (event.type === "PASSBOOK_BUSY") {
        return {
          state: { ...state, passbookBusy: true, passbookErrorKey: undefined },
          effects: [],
        };
      }
      if (event.type === "PASSBOOK_ERROR") {
        const errKey = event.errorKey ?? "passbook.unreadable";
        // Stay on passbook screen so the user sees the clear error frame & can retry or cancel
        return {
          state: {
            ...state,
            step: "passbook",
            passbookBusy: false,
            passbookErrorKey: errKey,
            pendingPassbook: null,
            promptKey: "passbook.ask",
            errorKey: errKey,
            failures: state.failures + 1,
            totalRetries: state.totalRetries + 1,
          },
          effects: [speakEffect(state.lang, errKey)],
        };
      }
      if (event.type === "PASSBOOK_RESULT") {
        const cleanAcc = event.accountNumber.replace(/\D/g, "");
        const holder = (event.name ?? "").trim().toUpperCase();
        const last4 = cleanAcc.slice(-4);
        const params = {
          name: holder || "CUSTOMER",
          last4,
        };
        const confirmState: MachineState = {
          ...state,
          step: "passbookConfirm",
          passbookBusy: false,
          passbookErrorKey: undefined,
          pendingPassbook: { accountNumber: cleanAcc, name: holder },
          promptKey: "passbook.found",
          promptParams: params,
          errorKey: undefined,
          failures: 0,
        };
        return {
          state: confirmState,
          effects: [speakEffect(state.lang, "passbook.found", params)],
        };
      }
      return { state, effects: [] };
    }

    case "passbookConfirm": {
      const yn =
        event.type === "YES"
          ? "yes"
          : event.type === "NO"
            ? "no"
            : event.type === "SPEECH"
              ? parseYesNo(event.input, state.lang)
              : null;

      if (yn === "yes" && state.pendingPassbook) {
        const { accountNumber, name } = state.pendingPassbook;
        const accepted: MachineState = {
          ...state,
          accountGroups: [accountNumber],
          name: name || state.name,
          pendingName: "",
          fromPassbook: true,
          pendingPassbook: null,
          safetyAlert: false,
        };
        if (accepted.returnToSummary) {
          return goToStep({ ...accepted, returnToSummary: false }, "summary", "summary.ask");
        }
        if (!accepted.name) {
          return goToStep(accepted, "name", "name.ask");
        }
        if (accepted.flowType === "address") {
          return goToStep(accepted, "address", "address.ask");
        }
        return goToStep(accepted, "amount", "amount.ask");
      }

      if (yn === "no") {
        return goToStep({ ...state, pendingPassbook: null }, "account", "account.ask");
      }

      if (event.type === "SPEECH") {
        return recordFailure({
          ...state,
          transcript: firstUtteranceText(event.input),
        });
      }
      return { state, effects: [] };
    }

    case "name": {
      if (state.pendingName) {
        const yn =
          event.type === "YES"
            ? "yes"
            : event.type === "NO"
              ? "no"
              : event.type === "SPEECH"
                ? parseYesNo(event.input, state.lang)
                : null;

        if (yn === "yes") {
          const committed: MachineState = {
            ...state,
            name: state.pendingName,
            pendingName: "",
            safetyAlert: false,
          };
          if (committed.returnToSummary) {
            return goToStep({ ...committed, returnToSummary: false }, "summary", "summary.ask");
          }
          if (committed.flowType === "address") {
            return goToStep(committed, "address", "address.ask");
          }
          return goToStep(committed, "amount", "amount.ask");
        }

        if (yn === "no") {
          return goToStep({ ...state, pendingName: "" }, "name", "name.ask");
        }

        if (event.type === "SPEECH") {
          return recordFailure({
            ...state,
            transcript: firstUtteranceText(event.input),
          });
        }
        return { state, effects: [] };
      }

      if (event.type === "SPEECH") {
        const raw = firstUtteranceText(event.input);
        const cleaned = normalizeText(raw)
          .replace(/[^\p{L}\p{M}\s.]/gu, " ")
          .replace(/\s+/g, " ")
          .trim();
        if (cleaned.length < 2) {
          return recordFailure({ ...state, transcript: raw });
        }
        const displayName = raw.trim().toUpperCase();
        return goToStep(
          {
            ...state,
            pendingName: displayName,
            transcript: raw,
            safetyAlert: false,
          },
          "name",
          "name.confirm",
          { name: displayName },
        );
      }
      return { state, effects: [] };
    }

    case "amount": {
      if (state.pendingAmount !== null && state.amountConfirmationsRemaining > 0) {
        const yn =
          event.type === "YES"
            ? "yes"
            : event.type === "NO"
              ? "no"
              : event.type === "SPEECH"
                ? parseYesNo(event.input, state.lang)
                : null;

        if (yn === "no") {
          return goToStep(
            {
              ...state,
              pendingAmount: null,
              amountConfirmationsRemaining: 0,
            },
            "amount",
            "amount.ask",
          );
        }

        if (yn === "yes") {
          const remaining = state.amountConfirmationsRemaining - 1;
          if (remaining > 0) {
            return goToStep(
              { ...state, amountConfirmationsRemaining: remaining },
              "amount",
              "amount.confirmHigh",
              { amount: formatINR(state.pendingAmount) },
            );
          }

          const finalAmount = state.pendingAmount;
          const committed: MachineState = {
            ...state,
            amount: finalAmount,
            amountWords: rupeesInWords(finalAmount),
            pendingAmount: null,
            amountConfirmationsRemaining: 0,
            safetyAlert: false,
          };

          if (committed.returnToSummary) {
            return goToStep({ ...committed, returnToSummary: false }, "summary", "summary.ask");
          }

          if (committed.flowType === "deposit") {
            return goToStep({ ...committed, notes: {}, notesMismatch: false }, "notes", "notes.ask");
          }
          if (committed.flowType === "fd") {
            return goToStep(committed, "fdTenure", "fdTenure.ask");
          }
          return goToStep(committed, "summary", "summary.ask");
        }

        if (event.type === "SPEECH") {
          return recordFailure({
            ...state,
            transcript: firstUtteranceText(event.input),
          });
        }
        return { state, effects: [] };
      }

      if (event.type === "SET_AMOUNT" && event.amount > 0) {
        const confirmations = event.amount > HIGH_VALUE_THRESHOLD ? 2 : 1;
        return goToStep(
          {
            ...state,
            pendingAmount: event.amount,
            amountWords: rupeesInWords(event.amount),
            amountConfirmationsRemaining: confirmations,
          },
          "amount",
          "amount.confirm",
          { amount: formatINR(event.amount) },
        );
      }

      if (event.type === "SPEECH") {
        const transcript = firstUtteranceText(event.input);
        const parsed = parseAmount(event.input, state.lang);
        if (parsed !== null && parsed > 0) {
          const confirmations = parsed > HIGH_VALUE_THRESHOLD ? 2 : 1;
          return goToStep(
            {
              ...state,
              pendingAmount: parsed,
              amountWords: rupeesInWords(parsed),
              amountConfirmationsRemaining: confirmations,
              transcript,
              safetyAlert: false,
            },
            "amount",
            "amount.confirm",
            { amount: formatINR(parsed) },
          );
        }
        return recordFailure({ ...state, transcript });
      }

      return { state, effects: [] };
    }

    case "notes": {
      if (event.type === "NOTES_RESET") {
        return goToStep({ ...state, notes: {}, notesMismatch: false }, "notes", "notes.ask");
      }

      if (event.type === "NOTES_USE_TOTAL") {
        const total = sumNotesValue(state.notes);
        if (total <= 0) {
          return goToStep({ ...state, notes: {}, notesMismatch: false }, "amount", "amount.ask");
        }
        return goToStep(
          {
            ...state,
            amount: total,
            amountWords: rupeesInWords(total),
            notesMismatch: false,
            returnToSummary: false,
          },
          "summary",
          "summary.ask",
        );
      }

      if (event.type === "NOTES_CHANGE") {
        const total = sumNotesValue(event.notes);
        return {
          state: {
            ...state,
            notes: event.notes,
            notesMismatch: total > state.amount,
            errorKey: total > state.amount ? "notes.mismatch" : undefined,
          },
          effects: [],
        };
      }

      if (event.type === "NOTES_DONE") {
        const total = sumNotesValue(state.notes);
        if (total === state.amount && state.amount > 0) {
          return goToStep(
            { ...state, notesMismatch: false, returnToSummary: false },
            "summary",
            "summary.ask",
          );
        }
        const params = {
          total: formatINR(total),
          amount: formatINR(state.amount),
        };
        return {
          state: {
            ...state,
            notesMismatch: true,
            promptKey: "notes.mismatch",
            promptParams: params,
            errorKey: "notes.mismatch",
          },
          effects: [speakEffect(state.lang, "notes.mismatch", params)],
        };
      }

      if (event.type === "SPEECH") {
        const transcript = firstUtteranceText(event.input);

        if (contains2000Note(event.input, state.lang)) {
          return {
            state: {
              ...state,
              transcript,
              errorKey: "notes.reject2000",
              promptKey: "notes.reject2000",
              failures: state.failures + 1,
              totalRetries: state.totalRetries + 1,
            },
            effects: [speakEffect(state.lang, "notes.reject2000")],
          };
        }

        const added = parseNotes(event.input, state.lang);
        if (Object.keys(added).length > 0) {
          const merged: Notes = { ...state.notes };
          for (const [denom, count] of Object.entries(added)) {
            const key = denom as keyof Notes;
            merged[key] = (merged[key] ?? 0) + (count ?? 0);
          }
          return evaluateNotesProgress({ ...state, transcript, safetyAlert: false }, merged);
        }

        return recordFailure({ ...state, transcript });
      }

      return { state, effects: [] };
    }

    case "fdTenure": {
      if (event.type === "SET_FD_TENURE") {
        const tenure = event.tenure.trim();
        if (!tenure) return { state, effects: [] };
        return goToStep(
          { ...state, fdTenure: tenure, returnToSummary: false, safetyAlert: false },
          "summary",
          "summary.ask",
        );
      }

      if (event.type === "SPEECH") {
        const transcript = firstUtteranceText(event.input);
        const parsed = parseFdTenure(event.input, state.lang);
        if (parsed) {
          return goToStep(
            {
              ...state,
              fdTenure: parsed,
              transcript,
              returnToSummary: false,
              safetyAlert: false,
            },
            "summary",
            "summary.ask",
          );
        }
        return recordFailure({ ...state, transcript });
      }

      return { state, effects: [] };
    }

    case "address": {
      if (state.pendingAddress) {
        const yn =
          event.type === "YES"
            ? "yes"
            : event.type === "NO"
              ? "no"
              : event.type === "SPEECH"
                ? parseYesNo(event.input, state.lang)
                : null;

        if (yn === "yes") {
          const committed: MachineState = {
            ...state,
            newAddress: state.pendingAddress,
            pendingAddress: "",
            returnToSummary: false,
            safetyAlert: false,
          };
          return goToStep(committed, "summary", "summary.ask");
        }

        if (yn === "no") {
          return goToStep({ ...state, pendingAddress: "" }, "address", "address.ask");
        }

        if (event.type === "SPEECH") {
          return recordFailure({
            ...state,
            transcript: firstUtteranceText(event.input),
          });
        }
        return { state, effects: [] };
      }

      if (event.type === "SET_ADDRESS") {
        const cleaned = event.address.replace(/\s+/g, " ").trim();
        if (cleaned.length < 4) {
          return recordFailure(state);
        }
        const displayAddr = cleaned.toUpperCase();
        return goToStep(
          { ...state, pendingAddress: displayAddr, safetyAlert: false },
          "address",
          "address.confirm",
          { address: displayAddr },
        );
      }

      if (event.type === "SPEECH") {
        const raw = firstUtteranceText(event.input);
        const cleaned = raw.replace(/\s+/g, " ").trim();
        if (cleaned.length < 4) {
          return recordFailure({ ...state, transcript: raw });
        }
        const displayAddr = cleaned.toUpperCase();
        return goToStep(
          {
            ...state,
            pendingAddress: displayAddr,
            transcript: raw,
            safetyAlert: false,
          },
          "address",
          "address.confirm",
          { address: displayAddr },
        );
      }

      return { state, effects: [] };
    }

    case "summary": {
      if (event.type === "SUMMARY_PRINT" || event.type === "YES") {
        return startPrintTransition(state);
      }
      if (event.type === "SUMMARY_CHANGE" || event.type === "NO") {
        return goToStep(state, "changeSelect", "summary.askChange");
      }
      if (event.type === "SPEECH") {
        const transcript = firstUtteranceText(event.input);
        const yn = parseYesNo(event.input, state.lang);
        if (yn === "yes") {
          return startPrintTransition({ ...state, transcript });
        }
        if (yn === "no") {
          return goToStep({ ...state, transcript }, "changeSelect", "summary.askChange");
        }
        return recordFailure({ ...state, transcript });
      }
      return { state, effects: [] };
    }

    case "changeSelect": {
      const chosenField =
        event.type === "SELECT_CHANGE_FIELD"
          ? event.field
          : event.type === "SPEECH"
            ? detectChangeField(event.input, state.lang)
            : null;

      if (chosenField) {
        const base: MachineState = { ...state, returnToSummary: true };
        if (chosenField === "account") {
          return goToStep(
            { ...base, accountGroups: [], fromPassbook: false },
            "account",
            "account.ask",
          );
        }
        if (chosenField === "name") {
          return goToStep({ ...base, pendingName: "" }, "name", "name.ask");
        }
        if (chosenField === "amount" && state.flowType !== "address") {
          return goToStep(
            {
              ...base,
              pendingAmount: null,
              amountConfirmationsRemaining: 0,
            },
            "amount",
            "amount.ask",
          );
        }
        if (chosenField === "notes" && state.flowType === "deposit") {
          return goToStep({ ...base, notes: {}, notesMismatch: false }, "notes", "notes.ask");
        }
        if (chosenField === "fdTenure" && state.flowType === "fd") {
          return goToStep(base, "fdTenure", "fdTenure.ask");
        }
        if (chosenField === "address" && state.flowType === "address") {
          return goToStep({ ...base, pendingAddress: "" }, "address", "address.ask");
        }
      }

      if (event.type === "SPEECH") {
        return recordFailure({
          ...state,
          transcript: firstUtteranceText(event.input),
        });
      }
      return { state, effects: [] };
    }

    case "token": {
      return { state, effects: [] };
    }

    default:
      return { state, effects: [] };
  }
}
