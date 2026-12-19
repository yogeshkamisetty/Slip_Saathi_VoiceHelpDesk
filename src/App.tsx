import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  ApiHttpError,
  createTicket,
  getHealth,
  getStaffSession,
  isLocalMode,
  isPreviewMode,
  listBranches,
  listForms,
  loginStaff,
  lookupCustomer,
  postMetrics,
  readPassbook,
  retryHealth,
  subscribePreviewMode,
  type FormDefinitionRecord,
  type OtpVerifyResponse,
  type PermissionRequestRecord,
} from "./api";
import { AccountProgress } from "./components/AccountProgress";
import { AmountDisplay } from "./components/AmountDisplay";
import { ChoiceButtons } from "./components/ChoiceButtons";
import { Icon } from "./components/Icon";
import { Keypad } from "./components/Keypad";
import { KioskUtilityBar } from "./components/KioskUtilityBar";
import { LanguageScreen } from "./components/LanguageScreen";
import { NotesEditor } from "./components/NotesEditor";
import { PassbookCapture } from "./components/PassbookCapture";
import { SafetyBanner } from "./components/SafetyBanner";
import { SlipPrint } from "./components/SlipPrint";
import { StartScreen } from "./components/StartScreen";
import { StepLayout } from "./components/StepLayout";
import { SummaryCard } from "./components/SummaryCard";
import { TestModePanel } from "./components/TestModePanel";
import { TokenScreen } from "./components/TokenScreen";
import { YesNoBar } from "./components/YesNoBar";
import {
  isSimulatedOffline,
  setSimulatedOffline,
  subscribeSimulatedOffline,
} from "./data/offlineMode";
import {
  clearLocalDraft,
  loadLocalDraft,
  saveLocalDraft,
} from "./data/localDb";
import type { KioskDraftRecord } from "./data/types";
import { FormsCatalog } from "./features/customer/FormsCatalog";
import { MyRequestsPanel } from "./features/customer/MyRequestsPanel";
import { OfflineBanner } from "./features/customer/OfflineBanner";
import { PermissionRequestCard } from "./features/customer/PermissionRequestCard";
import { VoiceConsentModal } from "./features/customer/VoiceConsentModal";
import { useIdleSession } from "./hooks/useIdleSession";
import { createTranslator } from "./i18n";
import {
  BRANCH_SETTINGS_STORAGE_KEY,
  buildSlipFromState,
  canFinishOpenAccount,
  createInitialState,
  DEFAULT_BRANCH_SETTINGS,
  getAccountDigits,
  sumNotesValue,
  transition,
  type EditableStep,
  type MachineEffect,
  type MachineEvent,
  type MachineState,
} from "./logic/machine";
import { parseYesNo, type RecognizerInput } from "./logic/parser";
import { submitTicketAndPrint } from "./logic/printSlip";
import { getStepSamples } from "./logic/samples";
import { formatINR } from "./logic/words";
import {
  createBrowserSpeechEngine,
  POST_SPEECH_GUARD_MS,
  SpeechInputFailure,
  type ListenExpectType,
  type SpeechRecognitionEngine,
} from "./speech/input";
import {
  createVoiceOutput,
  preloadLanguageAudio,
  type VoiceOutputController,
} from "./speech/output";
import type {
  BankBranch,
  BranchSettings,
  CustomerSession,
  MicState,
  SlipData,
  StaffSession,
} from "./types";
import { maskAccountNumber } from "./utils/format";
import {
  renderSamplePassbookToJpegBase64,
  resizePassbookBlobToJpegBase64,
} from "./utils/passbookImage";

export * from "./types";

const VoiceLab = lazy(() => import("./pages/VoiceLab").then((mod) => ({ default: mod.VoiceLab })));
const DemoVideoPlayer = lazy(() =>
  import("./pages/DemoVideoPlayer").then((mod) => ({ default: mod.DemoVideoPlayer })),
);
const AdminStaffPortal = lazy(() =>
  import("./components/AdminStaffPortal").then((mod) => ({ default: mod.AdminStaffPortal })),
);
const StaffLogin = lazy(() =>
  import("./components/StaffLogin").then((mod) => ({ default: mod.StaffLogin })),
);
const DemoSwitcher = lazy(() =>
  import("./components/DemoSwitcher").then((mod) => ({ default: mod.DemoSwitcher })),
);
const DemoSmsDrawer = lazy(() =>
  import("./components/DemoSmsDrawer").then((mod) => ({ default: mod.DemoSmsDrawer })),
);
const VoiceDoctorDrawer = lazy(() =>
  import("./features/customer/VoiceDoctorDrawer").then((mod) => ({
    default: mod.VoiceDoctorDrawer,
  })),
);
const NewAccountForm = lazy(() =>
  import("./components/NewAccountForm").then((mod) => ({ default: mod.NewAccountForm })),
);
const OtpVerificationModal = lazy(() =>
  import("./components/OtpVerificationModal").then((mod) => ({
    default: mod.OtpVerificationModal,
  })),
);
const SettingsDialog = lazy(() =>
  import("./components/SettingsDialog").then((mod) => ({ default: mod.SettingsDialog })),
);
const BuddyDrawer = lazy(() =>
  import("./features/customer/BuddyDrawer").then((mod) => ({ default: mod.BuddyDrawer })),
);

const VOICE_CONSENT_KEY = "slip-saathi.voice-consent";
const A11Y_HC_KEY = "slip-saathi.a11y";

function loadSavedBranchSettings(): BranchSettings {
  if (typeof window === "undefined") return DEFAULT_BRANCH_SETTINGS;
  try {
    const raw = window.localStorage.getItem(BRANCH_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_BRANCH_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<BranchSettings>;
    if (
      typeof parsed.bankName === "string" &&
      parsed.bankName.trim() &&
      typeof parsed.branchName === "string" &&
      parsed.branchName.trim() &&
      typeof parsed.branchCode === "string" &&
      parsed.branchCode.trim()
    ) {
      const accountLength =
        parsed.accountLength === null ||
        (typeof parsed.accountLength === "number" &&
          Number.isInteger(parsed.accountLength) &&
          parsed.accountLength >= 1 &&
          parsed.accountLength <= 24)
          ? parsed.accountLength
          : DEFAULT_BRANCH_SETTINGS.accountLength;
      return {
        bankName: parsed.bankName.trim(),
        branchName: parsed.branchName.trim(),
        branchCode: parsed.branchCode.trim(),
        accountLength,
      };
    }
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_BRANCH_SETTINGS;
}

function saveBranchSettings(settings: BranchSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BRANCH_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore
  }
}

export type AppViewMode = "kiosk" | "admin" | "lab" | "video" | "demo";

/**
 * Resolves ALL SPA routes cleanly (including /video, /demo, /kiosk, /register).
 */
export function resolvePathView(pathname?: string): AppViewMode {
  const path =
    pathname ?? (typeof window !== "undefined" ? window.location.pathname : "/");
  if (path === "/admin" || path === "/staff" || path === "/login") return "admin";
  if (path === "/lab") return "lab";
  if (path === "/video") return "video";
  if (path === "/demo") return "demo";
  return "kiosk";
}

function resolveListenExpect(state: MachineState): {
  expect: ListenExpectType | null;
  digitsNeeded?: number;
} {
  switch (state.step) {
    case "language":
      return { expect: "language" };
    case "purpose":
      return { expect: "purpose" };
    case "helpProblem":
      return { expect: "free" };
    case "helpConfirm":
    case "passbookConfirm":
    case "summary":
      return { expect: "yesno" };
    case "account": {
      const entered = getAccountDigits(state).length;
      const needed =
        state.branch.accountLength !== null ? Math.max(1, state.branch.accountLength - entered) : 9;
      return { expect: "digits", digitsNeeded: needed };
    }
    case "name":
      return { expect: state.pendingName ? "yesno" : "name" };
    case "amount":
      return { expect: state.pendingAmount !== null ? "yesno" : "amount" };
    case "notes":
      return { expect: "notes" };
    case "fdTenure":
      return { expect: "free" };
    case "address":
      return { expect: state.pendingAddress ? "yesno" : "free" };
    case "changeSelect":
      return { expect: "free" };
    default:
      return { expect: null };
  }
}

type PurposeSubView = "catalog" | "lookup" | "register" | "permission" | "myRequests";

export default function App() {
  const [appView, setAppView] = useState<AppViewMode>(() => resolvePathView());
  const [kioskLayout, setKioskLayout] = useState<boolean>(
    () => typeof window !== "undefined" && window.location.pathname === "/kiosk",
  );
  const [isOnline, setIsOnline] = useState<boolean>(
    () => (typeof navigator !== "undefined" ? navigator.onLine : true),
  );
  const [highContrast, setHighContrast] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem(A11Y_HC_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [simulatedOffline, setSimulatedOfflineState] = useState<boolean>(isSimulatedOffline);

  const [machineState, setMachineState] = useState<MachineState>(() =>
    createInitialState(loadSavedBranchSettings()),
  );
  const stateRef = useRef<MachineState>(machineState);
  stateRef.current = machineState;

  const [micState, setMicState] = useState<MicState>("idle");
  const [liveTranscript, setLiveTranscript] = useState("");
  const [voiceErrorKey, setVoiceErrorKey] = useState<string | undefined>();
  const [showMicAllowGuide, setShowMicAllowGuide] = useState(false);
  const [chromeNoticeVisible, setChromeNoticeVisible] = useState(false);
  const [forceFallbackButtons, setForceFallbackButtons] = useState(false);
  const [enlargeQuestionText, setEnlargeQuestionText] = useState(false);

  const [voiceConsentGranted, setVoiceConsentGranted] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem(VOICE_CONSENT_KEY) === "granted";
    } catch {
      return false;
    }
  });
  const [voiceConsentOpen, setVoiceConsentOpen] = useState(false);
  const [voiceDoctorOpen, setVoiceDoctorOpen] = useState(false);
  const [buddyOpen, setBuddyOpen] = useState(false);

  const [testModeOpen, setTestModeOpen] = useState(false);
  const [usedTestMode, setUsedTestMode] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showKeypadManual, setShowKeypadManual] = useState(false);
  const [showAddressManual, setShowAddressManual] = useState(false);
  const [typedNameDraft, setTypedNameDraft] = useState("");
  const [typedAmountDraft, setTypedAmountDraft] = useState("");
  const [typedAddressDraft, setTypedAddressDraft] = useState("");
  const [printSlipData, setPrintSlipData] = useState<SlipData | null>(null);
  const [lastTokenSlipData, setLastTokenSlipData] = useState<SlipData | null>(null);
  const [lastPanReminder, setLastPanReminder] = useState<boolean>(false);

  const [previewMode, setPreviewMode] = useState<boolean>(isPreviewMode());
  const [demoSmsMode, setDemoSmsMode] = useState<boolean>(isLocalMode());
  const [smsDrawerOpen, setSmsDrawerOpen] = useState<boolean>(false);
  const [smsFilterMobile, setSmsFilterMobile] = useState<string | undefined>();

  // Banking, Two-Tier Permissions & Draft state
  const [branches, setBranches] = useState<BankBranch[]>([]);
  const [forms, setForms] = useState<FormDefinitionRecord[]>([]);
  const [purposeSubView, setPurposeSubView] = useState<PurposeSubView>(() =>
    typeof window !== "undefined" && window.location.pathname === "/register"
      ? "register"
      : "catalog",
  );
  const [selectedPermissionForm, setSelectedPermissionForm] =
    useState<FormDefinitionRecord | null>(null);
  const activePermissionRef = useRef<PermissionRequestRecord | null>(null);
  const [savedDraft, setSavedDraft] = useState<KioskDraftRecord | null>(() =>
    loadLocalDraft<KioskDraftRecord>(),
  );

  const [customerSession, setCustomerSession] = useState<CustomerSession | null>(null);
  const [lookupInput, setLookupInput] = useState("");
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState<string | undefined>();

  const [otpModalOpen, setOtpModalOpen] = useState(false);
  const [txErrorBanner, setTxErrorBanner] = useState<string | undefined>();
  const pendingOtpTokenRef = useRef<string | undefined>(undefined);
  const pendingAccountIdRef = useRef<number | undefined>(undefined);

  // Staff Portal session state
  const [staffSession, setStaffSession] = useState<StaffSession | null>(null);
  const [staffLoginError, setStaffLoginError] = useState<string | undefined>();
  const [staffLoginBusy, setStaffLoginBusy] = useState(false);

  const sessionStartMsRef = useRef<number>(Date.now());
  const turnIdRef = useRef<number>(0);
  const micBlockedRef = useRef<boolean>(false);

  const voiceOutputRef = useRef<VoiceOutputController | null>(null);
  const speechEngineRef = useRef<SpeechRecognitionEngine | null>(null);
  const dispatchRef = useRef<(event: MachineEvent) => void>(() => {});

  if (!voiceOutputRef.current) {
    voiceOutputRef.current = createVoiceOutput({
      onBeforePlay: () => {
        void speechEngineRef.current?.cancel();
      },
      onPlayingChange: (playing) => {
        if (playing) {
          setMicState("speaking");
        } else {
          setMicState((prev) => (prev === "speaking" ? "idle" : prev));
        }
      },
      onVisualFallbackChange: (needsLargerText) => {
        setEnlargeQuestionText(needsLargerText);
      },
    });
  }

  if (!speechEngineRef.current) {
    speechEngineRef.current = createBrowserSpeechEngine({
      waitForOutputQuiet: () =>
        voiceOutputRef.current
          ? voiceOutputRef.current.waitForQuiet(POST_SPEECH_GUARD_MS)
          : Promise.resolve(),
      playBeep: () =>
        voiceOutputRef.current ? voiceOutputRef.current.playBeep() : Promise.resolve(),
      onNotice: (noticeKey) => {
        setVoiceErrorKey(noticeKey);
      },
    });
  }

  const t = createTranslator(machineState.lang);

  const navigateView = useCallback((nextView: AppViewMode) => {
    turnIdRef.current += 1;
    void speechEngineRef.current?.cancel();
    voiceOutputRef.current?.stop();
    if (typeof window !== "undefined") {
      const targetPath =
        nextView === "admin"
          ? "/admin"
          : nextView === "lab"
            ? "/lab"
            : nextView === "video"
              ? "/video"
              : nextView === "demo"
                ? "/demo"
                : "/";
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, "", targetPath);
      }
    }
    setAppView(nextView);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      turnIdRef.current += 1;
      void speechEngineRef.current?.cancel();
      voiceOutputRef.current?.stop();
      setAppView(resolvePathView());
    };
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    const unsubSimOffline = subscribeSimulatedOffline(setSimulatedOfflineState);
    window.addEventListener("popstate", onPopState);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      unsubSimOffline();
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = machineState.lang;
    // Lazy preload only the currently selected language pack (~2.4–2.9 MB)
    preloadLanguageAudio(machineState.lang);
  }, [machineState.lang]);

  const draftAccountDigits = getAccountDigits(machineState);

  // Debounced draft persistence triggered strictly by meaningful slip fields
  useEffect(() => {
    const isDraftStep =
      machineState.step === "account" ||
      machineState.step === "name" ||
      machineState.step === "amount" ||
      machineState.step === "notes" ||
      machineState.step === "fdTenure" ||
      machineState.step === "address" ||
      machineState.step === "summary";

    if (machineState.step === "token") {
      clearLocalDraft();
      setSavedDraft(null);
      return undefined;
    }
    if (!isDraftStep) return undefined;

    const timer = window.setTimeout(() => {
      const draft: KioskDraftRecord = {
        id: "current",
        step: machineState.step,
        lang: machineState.lang,
        flowType: machineState.flowType,
        branchCode: machineState.branch.branchCode,
        amount: machineState.amount,
        name: machineState.name,
        accountDigits: draftAccountDigits,
        fdTenure: machineState.fdTenure,
        newAddress: machineState.newAddress,
        permissionRequestId: activePermissionRef.current?.id,
        updatedAt: new Date().toISOString(),
      };
      saveLocalDraft(draft);
    }, 300);

    return () => window.clearTimeout(timer);
  }, [
    draftAccountDigits,
    machineState.amount,
    machineState.branch.branchCode,
    machineState.fdTenure,
    machineState.flowType,
    machineState.lang,
    machineState.name,
    machineState.newAddress,
    machineState.step,
  ]);

  useEffect(() => {
    const unsubscribe = subscribePreviewMode(setPreviewMode);
    void getHealth().then((h) => {
      setPreviewMode(isPreviewMode());
      setDemoSmsMode(h.demoSmsMode === "demo");
    });
    void listBranches()
      .then((list) => {
        if (list.length > 0) setBranches(list);
      })
      .catch(() => {});
    void listForms()
      .then(setForms)
      .catch(() => {});
    void getStaffSession().then((sess) => {
      if (sess) setStaffSession(sess);
    });

    // Do NOT auto-trap users in testModeOpen on mount — only show a gentle hint if unsupported
    const engine = speechEngineRef.current;
    if (!engine || !engine.isSupported) {
      setChromeNoticeVisible(true);
    } else {
      void engine.checkPermission().then((permState) => {
        if (permState === "denied") {
          micBlockedRef.current = true;
          setVoiceErrorKey("error.micBlocked");
          setShowMicAllowGuide(true);
          setForceFallbackButtons(true);
        }
      });
    }
    return unsubscribe;
  }, []);

  useEffect(() => {
    return () => {
      turnIdRef.current += 1;
      void speechEngineRef.current?.cancel();
      voiceOutputRef.current?.stop();
    };
  }, []);

  const handleSpeechInput = useCallback((input: RecognizerInput) => {
    const snap = stateRef.current;
    if (
      snap.step === "summary" &&
      !isPreviewMode() &&
      parseYesNo(input, snap.lang) === "yes" &&
      (snap.flowType === "withdraw" ||
        ((snap.flowType === "fd" || snap.flowType === "address") &&
          pendingAccountIdRef.current !== undefined)) &&
      !pendingOtpTokenRef.current
    ) {
      setMicState("idle");
      setOtpModalOpen(true);
      return;
    }
    setMicState("processing");
    dispatchRef.current({ type: "SPEECH", input });
  }, []);

  const runListenTurn = useCallback(
    async (myTurnId: number, playCueBeep: boolean) => {
      const engine = speechEngineRef.current;
      const output = voiceOutputRef.current;
      if (!engine || !output) return;

      const snapshot = stateRef.current;
      const { expect, digitsNeeded } = resolveListenExpect(snapshot);
      if (!expect) return;

      await output.waitForQuiet(POST_SPEECH_GUARD_MS);
      if (myTurnId !== turnIdRef.current) return;

      if (playCueBeep) {
        await output.playBeep();
        if (myTurnId !== turnIdRef.current) return;
      }

      setLiveTranscript("");
      try {
        const result = await engine.listen({
          lang: stateRef.current.lang,
          expect,
          digitsNeeded,
          onInterim: (interim) => {
            if (myTurnId === turnIdRef.current) {
              resetIdleRef.current();
              setLiveTranscript(interim);
            }
          },
          onState: (nextState) => {
            if (myTurnId === turnIdRef.current) {
              setMicState(nextState);
            }
          },
        });

        if (myTurnId !== turnIdRef.current) return;
        handleSpeechInput(result.alternatives);
      } catch (err) {
        if (myTurnId !== turnIdRef.current) return;
        if (err instanceof SpeechInputFailure) {
          if (err.cancelled) {
            setMicState("idle");
            return;
          }
          setMicState("error");
          setVoiceErrorKey(err.messageKey);
          if (err.openTestMode) {
            setChromeNoticeVisible(true);
          }
          if (err.showButtons) {
            setForceFallbackButtons(true);
          }
          if (err.showAllowMicGuide) {
            micBlockedRef.current = true;
            setShowMicAllowGuide(true);
          }
          if (err.code === "network" || err.code === "low-confidence" || err.code === "no-speech") {
            await output.speak(stateRef.current.lang, err.messageKey);
          }
        } else {
          setMicState("error");
        }
      }
    },
    [handleSpeechInput],
  );

  const runEffects = useCallback(
    (effects: MachineEffect[], myTurnId: number) => {
      const printEffect = effects.find((e) => e.type === "PRINT_SLIP");
      const ticketEffect = effects.find((e) => e.type === "CREATE_TICKET");
      const metricEffects = effects.filter((e) => e.type === "RECORD_METRIC");
      const speakEffects = effects.filter((e) => e.type === "SPEAK");

      for (const metric of metricEffects) {
        if (metric.type === "RECORD_METRIC") {
          const elapsedSeconds = Math.max(
            1,
            Math.round((Date.now() - sessionStartMsRef.current) / 1000),
          );
          void postMetrics({
            event: metric.event,
            lang: metric.lang,
            mode: usedTestMode ? "test" : "voice",
            seconds: elapsedSeconds,
            retries: metric.retries,
            usedPassbook: metric.usedPassbook,
          }).catch(() => {});
        }
      }

      if (printEffect && printEffect.type === "PRINT_SLIP") {
        void (async () => {
          const idemKey =
            typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
              ? crypto.randomUUID()
              : `${Date.now()}-${Math.random()}`;
          const otpTok = pendingOtpTokenRef.current;
          const accId = pendingAccountIdRef.current ?? customerSession?.accountId;
          const permId = activePermissionRef.current?.id;
          pendingOtpTokenRef.current = undefined;

          await submitTicketAndPrint({
            slip: printEffect.slip,
            ticketPayload:
              ticketEffect && ticketEffect.type === "CREATE_TICKET"
                ? {
                    ...ticketEffect.payload,
                    accountId: accId,
                    otpVerificationToken: otpTok,
                    permissionRequestId: permId,
                    fdTenure: printEffect.slip.fdTenure,
                    newAddress: printEffect.slip.newAddress,
                  }
                : undefined,
            createTicketFn: createTicket,
            idempotencyKey: idemKey,
            onPrint: (finalSlip) => {
              setTxErrorBanner(undefined);
              setLastPanReminder(finalSlip.type === "deposit" && finalSlip.amount >= 50000);
              setLastTokenSlipData(finalSlip);
              setPrintSlipData(finalSlip);
              clearLocalDraft();
              setSavedDraft(null);
              activePermissionRef.current = null;
              dispatchRef.current({
                type: "PRINT_COMPLETED",
                token: finalSlip.token,
              });
            },
            onError: (message) => {
              setPrintSlipData(null);
              setTxErrorBanner(message);
              dispatchRef.current({ type: "PRINT_FAILED" });
            },
          });
        })();
        return;
      }

      if (ticketEffect && ticketEffect.type === "CREATE_TICKET") {
        void (async () => {
          try {
            const res = await createTicket(ticketEffect.payload);
            dispatchRef.current({ type: "TICKET_CREATED", token: res.token });
          } catch {
            // Leave token empty if ticket submission fails
          }
        })();
      }

      if (speakEffects.length > 0) {
        void (async () => {
          await speechEngineRef.current?.cancel();
          for (const sp of speakEffects) {
            if (myTurnId !== turnIdRef.current) return;
            if (sp.type === "SPEAK") {
              await voiceOutputRef.current?.speak(sp.lang, sp.key, sp.params);
            }
          }
          if (myTurnId !== turnIdRef.current) return;
          const { expect } = resolveListenExpect(stateRef.current);
          if (expect && !testModeOpen && voiceConsentGranted && !micBlockedRef.current) {
            await runListenTurn(myTurnId, true);
          } else {
            setMicState("idle");
          }
        })();
      } else {
        setMicState((prev) => (prev === "processing" ? "idle" : prev));
      }
    },
    [customerSession?.accountId, runListenTurn, testModeOpen, usedTestMode, voiceConsentGranted],
  );

  const resetIdleRef = useRef<() => void>(() => {});

  const dispatch = useCallback(
    (event: MachineEvent) => {
      turnIdRef.current += 1;
      const myTurnId = turnIdRef.current;

      if (event.type !== "IDLE_TICK" && event.type !== "IDLE_WARN" && event.type !== "IDLE_CLEAR") {
        resetIdleRef.current();
        voiceOutputRef.current?.unlock();
      }

      if (event.type === "IDLE_CLEAR") {
        clearLocalDraft();
        setSavedDraft(null);
        setLastTokenSlipData(null);
        activePermissionRef.current = null;
      }

      if (event.type === "START" || event.type === "RESTART") {
        sessionStartMsRef.current = Date.now();
        setUsedTestMode(false);
        setForceFallbackButtons(false);
        setShowKeypadManual(false);
        setShowAddressManual(false);
        setTypedNameDraft("");
        setTypedAmountDraft("");
        setTypedAddressDraft("");
        setVoiceErrorKey(undefined);
        setPrintSlipData(null);
        setLastTokenSlipData(null);
        setCustomerSession(null);
        setLookupInput("");
        setLookupError(undefined);
        setPurposeSubView("catalog");
        setSelectedPermissionForm(null);
        activePermissionRef.current = null;
        setOtpModalOpen(false);
        setTxErrorBanner(undefined);
        pendingOtpTokenRef.current = undefined;
        pendingAccountIdRef.current = undefined;
      } else {
        setVoiceErrorKey(undefined);
        setTxErrorBanner(undefined);
      }

      const prev = stateRef.current;
      const result = transition(prev, event);
      stateRef.current = result.state;
      setMachineState(result.state);
      setLiveTranscript("");
      runEffects(result.effects, myTurnId);
    },
    [runEffects],
  );

  dispatchRef.current = dispatch;

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }, [appView, machineState.step, purposeSubView]);

  // 45s idle warn & 60s idle clear via reusable hook (pauses when tab hidden / speaking)
  const { remainingSeconds: idleRemainingSeconds, resetActivity: resetIdleActivity } =
    useIdleSession({
      enabled: appView === "kiosk",
      isPaused: () => stateRef.current.step === "start" || Boolean(voiceOutputRef.current?.isPlaying),
      warnAfterSeconds: 45,
      clearAfterSeconds: 60,
      onActivity: () => {
        voiceOutputRef.current?.unlock();
      },
      onTick: (elapsedSeconds) => {
        dispatch({ type: "IDLE_TICK", elapsedSeconds });
      },
    });
  resetIdleRef.current = resetIdleActivity;

  // Clean barge-in with explicit consent check & dynamic support re-check
  const handleMicPress = useCallback(() => {
    resetIdleRef.current();
    const output = voiceOutputRef.current;
    const engine = speechEngineRef.current;
    output?.unlock();
    if (!engine || !output) return;

    turnIdRef.current += 1;
    const myTurnId = turnIdRef.current;

    if (engine.isActive) {
      void engine.cancel();
      setMicState("idle");
      return;
    }

    if (output.isPlaying) {
      output.stop();
    }

    if (!engine.isSupported) {
      setChromeNoticeVisible(true);
      setForceFallbackButtons(true);
      setMicState("error");
      setVoiceErrorKey("ui.useChrome");
      return;
    }

    if (!voiceConsentGranted) {
      setVoiceConsentOpen(true);
      return;
    }

    setTestModeOpen(false);
    setVoiceErrorKey(undefined);
    setShowMicAllowGuide(false);
    micBlockedRef.current = false;
    void runListenTurn(myTurnId, true);
  }, [runListenTurn, voiceConsentGranted]);

  const runPassbookScan = useCallback(
    async (getJpegBase64: () => Promise<string>, isSample: boolean) => {
      dispatch({ type: "PASSBOOK_BUSY" });
      try {
        const imageBase64 = await getJpegBase64();
        const scanned = await readPassbook(imageBase64, "image/jpeg", { isSample });
        if (scanned.accountNumber) {
          try {
            const matched = await lookupCustomer(scanned.accountNumber);
            setCustomerSession(matched);
            pendingAccountIdRef.current = matched.accountId;
          } catch {
            // Allow passbook scan to proceed even if account isn't in seeded DB
          }
        }
        dispatch({
          type: "PASSBOOK_RESULT",
          accountNumber: scanned.accountNumber,
          name: scanned.name,
        });
      } catch (err) {
        let errorKey = "passbook.unreadable";
        if (err instanceof ApiHttpError) {
          if (err.status === 429 || err.code === "BUSY") {
            errorKey = "passbook.busy";
          } else if (err.status === 503 || err.code === "KEY_NOT_SET") {
            errorKey = "passbook.unavailable";
          }
        }
        dispatch({ type: "PASSBOOK_ERROR", errorKey });
      }
    },
    [dispatch],
  );

  // Route: /lab
  if (appView === "lab") {
    return (
      <Suspense
        fallback={
          <main className="flex min-h-screen items-center justify-center bg-[#FBF8F1] text-[22px] font-bold text-[#0A3678]">
            Loading Voice Lab…
          </main>
        }
      >
        <VoiceLab />
      </Suspense>
    );
  }

  // Route: /video
  if (appView === "video") {
    return (
      <Suspense
        fallback={
          <main className="flex min-h-screen items-center justify-center bg-[#111827] text-[22px] font-bold text-white">
            Loading demo player…
          </main>
        }
      >
        <DemoVideoPlayer onExit={() => navigateView("kiosk")} />
      </Suspense>
    );
  }

  // Route: /demo
  if (appView === "demo") {
    return (
      <>
        <div className="fixed top-3 left-3 z-50 print:hidden">
          <button
            type="button"
            onClick={() => navigateView("kiosk")}
            className="kiosk-focus min-h-12 rounded-[16px] border-2 border-[#0A3678] bg-white px-4 py-2 text-[16px] font-bold text-[#0A3678] shadow-md"
          >
            ← Slip Saathi App
          </button>
        </div>
        <Suspense
          fallback={
            <main className="flex min-h-screen items-center justify-center bg-[#FBF8F1] text-[20px] font-bold text-[#0A3678]">
              Loading Demo Switcher…
            </main>
          }
        >
          <DemoSwitcher />
        </Suspense>
      </>
    );
  }

  // Route: /admin, /staff, /login
  if (appView === "admin") {
    return (
      <div className="relative min-h-screen bg-[#FBF8F1]">
        <Suspense
          fallback={
            <main className="flex min-h-screen items-center justify-center bg-[#FBF8F1] text-[20px] font-bold text-[#0A3678]">
              Loading Staff Portal…
            </main>
          }
        >
          {!staffSession ? (
            <>
              <div className="fixed top-4 left-4 z-50 print:hidden">
                <button
                  type="button"
                  onClick={() => navigateView("kiosk")}
                  className="kiosk-focus min-h-12 rounded-[16px] border-2 border-[#0A3678] bg-white px-4 py-2 text-[16px] font-bold text-[#0A3678] shadow-md hover:bg-[#EFF6FF]"
                >
                  ← {t("kioskDeskBtn")}
                </button>
              </div>
              <StaffLogin
                error={staffLoginError}
                busy={staffLoginBusy}
                onSubmit={(username, password) => {
                  setStaffLoginBusy(true);
                  setStaffLoginError(undefined);
                  void loginStaff(username, password)
                    .then((session) => setStaffSession(session))
                    .catch((err) => {
                      if (err instanceof ApiHttpError) {
                        setStaffLoginError(err.serverMessage || err.code);
                      } else {
                        setStaffLoginError("Unable to sign in.");
                      }
                    })
                    .finally(() => setStaffLoginBusy(false));
                }}
              />
            </>
          ) : (
            <AdminStaffPortal
              session={staffSession}
              demoSmsMode={demoSmsMode}
              onLogout={() => setStaffSession(null)}
              onBackToKiosk={() => navigateView("kiosk")}
              onOpenSmsInbox={() => {
                setSmsFilterMobile(undefined);
                setSmsDrawerOpen(true);
              }}
            />
          )}
        </Suspense>
        {smsDrawerOpen && (
          <Suspense fallback={null}>
            <DemoSmsDrawer
              open={smsDrawerOpen}
              initialMobile={smsFilterMobile}
              onClose={() => setSmsDrawerOpen(false)}
            />
          </Suspense>
        )}
      </div>
    );
  }

  const totalSteps =
    machineState.flowType === "deposit" || machineState.flowType === "fd" ? 6 : 5;
  const displayedTranscript = liveTranscript || machineState.transcript;
  const displayedError = voiceErrorKey
    ? showMicAllowGuide
      ? `${t(voiceErrorKey)} ${t("ui.micAllowHelp")}`
      : t(voiceErrorKey)
    : machineState.errorKey
      ? t(machineState.errorKey, machineState.promptParams)
      : undefined;
  const showFallbackControls = machineState.failures >= 2 || forceFallbackButtons;

  const stepLayoutCommon = {
    t,
    totalSteps,
    branchLabel: `${machineState.branch.branchName} (${machineState.branch.branchCode})`,
    micState,
    transcript: displayedTranscript,
    errorText: displayedError,
    enlargeQuestion: enlargeQuestionText,
    onMic: handleMicPress,
    onRepeat: () => dispatch({ type: "REPEAT" }),
    onCallStaff: () => dispatch({ type: "CALL_STAFF" }),
    onBack: () => dispatch({ type: "BACK" }),
    onOpenSettings: () => setSettingsOpen(true),
  };

  const currentQuestion = t(machineState.promptKey, machineState.promptParams);
  const accountDigits = getAccountDigits(machineState);
  const notesTotal = sumNotesValue(machineState.notes);

  const handleSelectDirectForm = (form: FormDefinitionRecord) => {
    if (form.code === "cheque_deposit") {
      activePermissionRef.current = null;
      dispatch({ type: "CHOOSE_PURPOSE", choice: "deposit" });
      return;
    }
    if (form.code === "help") {
      dispatch({ type: "CHOOSE_PURPOSE", choice: "other" });
      return;
    }
    if (customerSession && customerSession.status !== "ACTIVE") {
      setLookupError(t("ui.pendingKycBlock"));
      setPurposeSubView("lookup");
      return;
    }
    activePermissionRef.current = null;
    dispatch({
      type: "CHOOSE_PURPOSE",
      choice: (form.flowType ?? "deposit") as "deposit" | "withdraw" | "fd" | "address" | "other",
    });
  };

  const handleRequestApprovalForm = (form: FormDefinitionRecord) => {
    if (form.code === "new_account") {
      setPurposeSubView("register");
      return;
    }
    setSelectedPermissionForm(form);
    setPurposeSubView("permission");
  };

  const handleUnlockAndFill = (req: PermissionRequestRecord) => {
    activePermissionRef.current = req;
    if (req.formCode === "withdraw_high") {
      dispatch({ type: "CHOOSE_PURPOSE", choice: "withdraw" });
      if (req.requestedAmount) {
        dispatch({ type: "SET_AMOUNT", amount: req.requestedAmount });
      }
      return;
    }
    if (req.formCode === "fd") {
      dispatch({ type: "CHOOSE_PURPOSE", choice: "fd" });
      if (req.requestedAmount) {
        dispatch({ type: "SET_AMOUNT", amount: req.requestedAmount });
      }
      return;
    }
    if (req.formCode === "address") {
      dispatch({ type: "CHOOSE_PURPOSE", choice: "address" });
      return;
    }
    dispatch({ type: "CHOOSE_PURPOSE", choice: "other" });
  };

  let activeScreen: ReactNode;

  switch (machineState.step) {
    case "start":
      activeScreen = (
        <StartScreen
          title={t("appName")}
          buttonLabel={t("tapToBegin")}
          helperText={t("ui.startHint")}
          bankLabel={machineState.branch.bankName}
          capabilitiesText={t("ui.startCapabilities")}
          onStart={() => dispatch({ type: "START" })}
        />
      );
      break;

    case "language":
      activeScreen = (
        <LanguageScreen
          micState={micState}
          transcript={displayedTranscript}
          onMic={handleMicPress}
          onSelect={(lang) => {
            preloadLanguageAudio(lang);
            dispatch({ type: "SELECT_LANGUAGE", lang });
          }}
        />
      );
      break;

    case "purpose":
      activeScreen = (
        <StepLayout {...stepLayoutCommon} step={1} icon="purpose" question={currentQuestion}>
          <div className="mb-5 flex flex-wrap items-center justify-center gap-2">
            {(
              [
                ["catalog", "Forms & Services"],
                ["lookup", customerSession ? "Account Linked ✓" : "Quick Lookup"],
                ["myRequests", "My Requests & Slips"],
                ["register", "Open New Account"],
              ] as [PurposeSubView, string][]
            ).map(([viewKey, label]) => (
              <button
                key={viewKey}
                type="button"
                onClick={() => setPurposeSubView(viewKey)}
                className={`kiosk-focus min-h-11 rounded-full border-2 px-4 py-1.5 text-[14px] font-bold transition-colors ${
                  purposeSubView === viewKey
                    ? "border-[#0A3678] bg-[#0A3678] text-white"
                    : "border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#EBF2FD]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {purposeSubView === "register" && (
            <Suspense
              fallback={
                <div className="kiosk-card mx-auto max-w-2xl p-6 text-center font-bold text-[#0A3678]">
                  Loading registration form…
                </div>
              }
            >
              <NewAccountForm
                branches={branches}
                defaultBranchCode={machineState.branch.branchCode}
                lang={machineState.lang}
                demoSmsMode={demoSmsMode}
                onCancel={() => setPurposeSubView("catalog")}
                onOpenSmsInbox={(mob) => {
                  setSmsFilterMobile(mob);
                  setSmsDrawerOpen(true);
                }}
              />
            </Suspense>
          )}

          {purposeSubView === "permission" && selectedPermissionForm && (
            <PermissionRequestCard
              form={selectedPermissionForm}
              branchCode={machineState.branch.branchCode}
              lang={machineState.lang}
              customerSession={customerSession}
              onSubmitted={() => {}}
              onCancel={() => setPurposeSubView("catalog")}
              onOpenMyRequests={() => setPurposeSubView("myRequests")}
            />
          )}

          {purposeSubView === "myRequests" && (
            <MyRequestsPanel
              onUnlockAndFill={handleUnlockAndFill}
              onBack={() => setPurposeSubView("catalog")}
            />
          )}

          {purposeSubView === "lookup" && (
            <div className="kiosk-card mx-auto max-w-2xl space-y-4 p-5">
              <div>
                <h2 className="text-[20px] font-black text-[#0A3678]">{t("ui.lookupHeading")}</h2>
                <p className="mt-1 text-[14px] font-medium text-[#475569]">{t("ui.lookupHint")}</p>
              </div>
              {customerSession ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border-2 border-[#15803D] bg-[#F0FDF4] p-4">
                  <div>
                    <p className="font-black text-[#15803D]">
                      {customerSession.maskedName} • {customerSession.maskedAccount}
                    </p>
                    <p className="text-[13px] font-semibold text-[#334155]">
                      {customerSession.branchName} • {customerSession.status}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomerSession(null);
                      pendingAccountIdRef.current = undefined;
                      setLookupInput("");
                    }}
                    className="rounded-[10px] border border-[#334155] bg-white px-3 py-1.5 text-[14px] font-bold"
                  >
                    {t("ui.switchCustomer")}
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setLookupError(undefined);
                    setLookupBusy(true);
                    void lookupCustomer(lookupInput.trim())
                      .then((found) => {
                        setCustomerSession(found);
                        pendingAccountIdRef.current = found.accountId;
                        const targetBranch = branches.find((b) => b.code === found.bankCode);
                        dispatch({
                          type: "SET_LOOKUP_ACCOUNT",
                          maskedAccountLabel: found.maskedAccount,
                          name: found.maskedName,
                          branch: targetBranch
                            ? {
                                bankName: targetBranch.name,
                                branchName: targetBranch.branchName,
                                branchCode: targetBranch.code,
                                accountLength: targetBranch.accountLength,
                              }
                            : machineState.branch,
                        });
                        setPurposeSubView("catalog");
                      })
                      .catch((err) => {
                        setLookupError(
                          err instanceof ApiHttpError
                            ? err.serverMessage || err.code
                            : "Account not found.",
                        );
                      })
                      .finally(() => setLookupBusy(false));
                  }}
                  className="flex flex-wrap gap-2"
                >
                  <input
                    type="text"
                    value={lookupInput}
                    onChange={(e) => setLookupInput(e.target.value)}
                    placeholder="Try 9848011223 or 123456784521"
                    className="kiosk-focus min-h-12 flex-1 rounded-[12px] border-2 border-[#0A3678] px-3 text-[16px] font-bold tabular-nums"
                  />
                  <button
                    type="submit"
                    disabled={lookupBusy || lookupInput.trim().length < 10}
                    className="min-h-12 rounded-[12px] bg-[#0A3678] px-5 font-bold text-white disabled:opacity-50"
                  >
                    {lookupBusy ? t("ui.checking") : t("ui.fetchDetails")}
                  </button>
                </form>
              )}
              {lookupError && (
                <p role="alert" className="text-[14px] font-bold text-[#B91C1C]">
                  {lookupError}
                </p>
              )}
            </div>
          )}

          {purposeSubView === "catalog" && (
            <FormsCatalog
              forms={forms}
              lang={machineState.lang}
              onSelectDirect={handleSelectDirectForm}
              onRequestApproval={handleRequestApprovalForm}
            />
          )}
        </StepLayout>
      );
      break;

    case "helpProblem":
      activeScreen = (
        <StepLayout {...stepLayoutCommon} step={2} icon="help" question={currentQuestion}>
          <div className="mx-auto max-w-2xl space-y-4">
            <ChoiceButtons
              options={[
                { id: "Passbook update", label: t("showPassbook"), icon: "other" },
                { id: "Pension inquiry", label: "Pension Check", icon: "other" },
                { id: "Counter assistance", label: t("callStaff"), icon: "other" },
              ]}
              onChoose={(problemText) => handleSpeechInput(problemText)}
            />
          </div>
        </StepLayout>
      );
      break;

    case "helpConfirm":
      activeScreen = (
        <StepLayout {...stepLayoutCommon} step={3} icon="help" question={currentQuestion}>
          <div className="mx-auto mb-6 max-w-2xl rounded-[20px] border-2 border-[#E5E7EB] bg-white p-6 text-center text-[24px] font-bold text-[#0A3678]">
            {machineState.helpMessage}
          </div>
          <YesNoBar
            yesLabel={t("yes")}
            noLabel={t("no")}
            onYes={() => dispatch({ type: "YES" })}
            onNo={() => dispatch({ type: "NO" })}
          />
        </StepLayout>
      );
      break;

    case "account": {
      const keypadVisible = showKeypadManual || showFallbackControls;
      const canFinish = canFinishOpenAccount(machineState);
      activeScreen = (
        <StepLayout {...stepLayoutCommon} step={2} icon="account" question={currentQuestion}>
          <AccountProgress
            digits={accountDigits}
            expectedLength={machineState.branch.accountLength}
            masked={false}
          />

          <div className="mx-auto mt-6 flex max-w-3xl flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={handleMicPress}
              className="kiosk-focus-on-primary flex min-h-14 items-center gap-2 rounded-[16px] border-2 border-[#0A3678] bg-[#0A3678] px-5 py-3 text-[18px] font-bold text-white"
            >
              <Icon name="mic" size={24} />
              <span>{t("sayNumber")}</span>
            </button>

            <button
              type="button"
              onClick={() => dispatch({ type: "OPEN_PASSBOOK" })}
              className="kiosk-focus flex min-h-14 items-center gap-2 rounded-[16px] border-2 border-[#0A3678] bg-white px-5 py-3 text-[18px] font-bold text-[#0A3678]"
            >
              <Icon name="passbook" size={24} />
              <span>{t("showPassbook")}</span>
            </button>

            <button
              type="button"
              aria-expanded={keypadVisible}
              onClick={() => setShowKeypadManual((prev) => !prev)}
              className="kiosk-focus flex min-h-14 items-center gap-2 rounded-[16px] border-2 border-[#0A3678] bg-white px-5 py-3 text-[18px] font-bold text-[#0A3678]"
            >
              <Icon name="keypad" size={24} />
              <span>{keypadVisible ? t("hideNumberPad") : t("useNumberPad")}</span>
            </button>

            {machineState.branch.accountLength === null && canFinish && (
              <button
                type="button"
                onClick={() => dispatch({ type: "ACCOUNT_DONE" })}
                className="kiosk-focus-on-primary flex min-h-14 items-center gap-2 rounded-[16px] bg-[#15803D] px-5 py-3 text-[18px] font-bold text-white"
              >
                <Icon name="check" size={24} />
                <span>{t("finishAccount")}</span>
              </button>
            )}
          </div>

          {keypadVisible && (
            <div className="mt-5">
              <Keypad
                deleteLabel={t("clearDigit")}
                doneLabel={t("doneKeypad")}
                onDigit={(digit) => dispatch({ type: "KEYPAD_DIGIT", digit })}
                onDelete={() => dispatch({ type: "KEYPAD_DELETE" })}
                onDone={() => dispatch({ type: "ACCOUNT_DONE" })}
              />
            </div>
          )}
        </StepLayout>
      );
      break;
    }

    case "passbook":
      activeScreen = (
        <StepLayout {...stepLayoutCommon} step={2} icon="passbook" question={currentQuestion}>
          <PassbookCapture
            t={t}
            busy={machineState.passbookBusy}
            errorText={machineState.passbookErrorKey ? t(machineState.passbookErrorKey) : undefined}
            onCapture={(blob) => {
              void runPassbookScan(() => resizePassbookBlobToJpegBase64(blob), false);
            }}
            onUseSample={() => {
              void runPassbookScan(() => renderSamplePassbookToJpegBase64(), true);
            }}
            onCancel={() => dispatch({ type: "CANCEL_PASSBOOK" })}
          />
        </StepLayout>
      );
      break;

    case "passbookConfirm":
      activeScreen = (
        <StepLayout {...stepLayoutCommon} step={2} icon="passbook" question={currentQuestion}>
          {machineState.pendingPassbook && (
            <div className="mx-auto mb-6 max-w-3xl space-y-2 rounded-[20px] border-2 border-[#E5E7EB] bg-white px-6 py-6 text-center">
              <p className="break-words text-[34px] font-black uppercase leading-tight text-[#0A3678] md:text-[44px]">
                {machineState.pendingPassbook.name}
              </p>
              <p className="text-[26px] font-bold tracking-wider text-[#111827]">
                {maskAccountNumber(machineState.pendingPassbook.accountNumber)}
              </p>
            </div>
          )}
          <YesNoBar
            yesLabel={t("yes")}
            noLabel={t("no")}
            onYes={() => dispatch({ type: "YES" })}
            onNo={() => dispatch({ type: "NO" })}
          />
        </StepLayout>
      );
      break;

    case "name":
      activeScreen = (
        <StepLayout {...stepLayoutCommon} step={3} icon="name" question={currentQuestion}>
          {machineState.pendingName ? (
            <>
              <div className="mx-auto max-w-3xl rounded-[20px] border-2 border-[#E5E7EB] bg-white px-6 py-7 text-center">
                <p className="break-words text-[40px] font-black uppercase leading-tight text-[#0A3678] md:text-[58px]">
                  {machineState.pendingName}
                </p>
              </div>
              <div className="mt-6">
                <YesNoBar
                  yesLabel={t("yes")}
                  noLabel={t("no")}
                  onYes={() => dispatch({ type: "YES" })}
                  onNo={() => dispatch({ type: "NO" })}
                />
              </div>
            </>
          ) : (
            <form
              className="mx-auto flex max-w-xl flex-col gap-3 rounded-[20px] border-2 border-[#E5E7EB] bg-white p-5"
              onSubmit={(e) => {
                e.preventDefault();
                if (typedNameDraft.trim()) {
                  handleSpeechInput(typedNameDraft.trim());
                  setTypedNameDraft("");
                }
              }}
            >
              <label className="text-[17px] font-bold">
                {t("typeNameFallback")}
                <input
                  type="text"
                  value={typedNameDraft}
                  onChange={(e) => setTypedNameDraft(e.target.value)}
                  className="kiosk-focus mt-2 min-h-14 w-full rounded-[16px] border-2 border-[#0A3678] px-4 text-[20px] font-bold uppercase"
                />
              </label>
              <button
                type="submit"
                className="kiosk-focus-on-primary min-h-14 rounded-[16px] bg-[#0A3678] px-6 py-2.5 text-[18px] font-bold text-white"
              >
                {t("confirmTypedName")}
              </button>
            </form>
          )}
        </StepLayout>
      );
      break;

    case "amount":
      activeScreen = (
        <StepLayout {...stepLayoutCommon} step={4} icon="amount" question={currentQuestion}>
          {machineState.pendingAmount !== null ? (
            <>
              <AmountDisplay amount={machineState.pendingAmount} words={machineState.amountWords} />
              <div className="mt-6">
                <YesNoBar
                  yesLabel={t("yes")}
                  noLabel={t("no")}
                  onYes={() => dispatch({ type: "YES" })}
                  onNo={() => dispatch({ type: "NO" })}
                />
              </div>
            </>
          ) : (
            <div className="mx-auto max-w-md space-y-4">
              <AmountDisplay amount={Number(typedAmountDraft || "0")} />
              <Keypad
                deleteLabel={t("clearDigit")}
                doneLabel={t("useAmountButton")}
                onDigit={(d) =>
                  setTypedAmountDraft((prev) => (prev.length < 8 ? `${prev}${d}` : prev))
                }
                onDelete={() => setTypedAmountDraft((prev) => prev.slice(0, -1))}
                onDone={() => {
                  const val = Number(typedAmountDraft);
                  if (val > 0) {
                    dispatch({ type: "SET_AMOUNT", amount: val });
                    setTypedAmountDraft("");
                  }
                }}
              />
            </div>
          )}
        </StepLayout>
      );
      break;

    case "notes":
      activeScreen = (
        <StepLayout {...stepLayoutCommon} step={5} icon="notes" question={currentQuestion}>
          <NotesEditor
            t={t}
            notes={machineState.notes}
            onChange={(notes) => dispatch({ type: "NOTES_CHANGE", notes })}
            total={notesTotal}
            expected={machineState.amount}
          />
          {machineState.notesMismatch ? (
            <div className="mx-auto mt-5 grid max-w-3xl grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => dispatch({ type: "NOTES_RESET" })}
                className="kiosk-focus flex min-h-16 items-center justify-center gap-2 rounded-[16px] border-2 border-[#B91C1C] bg-white px-5 py-3 text-[19px] font-bold text-[#B91C1C]"
              >
                <Icon name="repeat" size={24} />
                <span>{t("notesResetBtn")}</span>
              </button>
              {notesTotal > 0 && (
                <button
                  type="button"
                  onClick={() => dispatch({ type: "NOTES_USE_TOTAL" })}
                  className="kiosk-focus-on-primary flex min-h-16 items-center justify-center gap-2 rounded-[16px] bg-[#0A3678] px-5 py-3 text-[19px] font-bold text-white"
                >
                  <Icon name="check" size={24} />
                  <span>{t("notesUseTotalBtn", { total: formatINR(notesTotal) })}</span>
                </button>
              )}
            </div>
          ) : (
            notesTotal > 0 && (
              <div className="mx-auto mt-5 flex max-w-3xl justify-center">
                <button
                  type="button"
                  onClick={() => dispatch({ type: "NOTES_DONE" })}
                  className="kiosk-focus-on-primary flex min-h-14 items-center gap-2 rounded-[16px] bg-[#15803D] px-7 py-3 text-[20px] font-bold text-white"
                >
                  <Icon name="check" size={24} />
                  <span>{t("notesContinueBtn")}</span>
                </button>
              </div>
            )
          )}
        </StepLayout>
      );
      break;

    case "fdTenure":
      activeScreen = (
        <StepLayout {...stepLayoutCommon} step={5} icon="fd" question={currentQuestion}>
          <div className="mx-auto grid w-full max-w-4xl grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { value: "6 Months", label: t("fdTenure6m") },
              { value: "1 Year", label: t("fdTenure1y") },
              { value: "2 Years", label: t("fdTenure2y") },
              { value: "3 Years", label: t("fdTenure3y") },
              { value: "5 Years", label: t("fdTenure5y") },
            ].map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => dispatch({ type: "SET_FD_TENURE", tenure: opt.value })}
                className="kiosk-focus flex min-h-20 items-center justify-center gap-2 rounded-[18px] border-2 border-[#0A3678] bg-white px-5 py-4 text-[22px] font-bold text-[#0A3678] hover:bg-[#EFF6FF]"
              >
                <Icon name="clock" size={24} />
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
        </StepLayout>
      );
      break;

    case "address": {
      const addressFormVisible = showAddressManual || showFallbackControls;
      activeScreen = (
        <StepLayout {...stepLayoutCommon} step={4} icon="address" question={currentQuestion}>
          {machineState.pendingAddress ? (
            <>
              <div className="mx-auto max-w-3xl rounded-[20px] border-2 border-[#E5E7EB] bg-white px-6 py-7 text-center">
                <p className="break-words text-[26px] font-black uppercase text-[#0A3678]">
                  {machineState.pendingAddress}
                </p>
              </div>
              <div className="mt-6">
                <YesNoBar
                  yesLabel={t("yes")}
                  noLabel={t("no")}
                  onYes={() => dispatch({ type: "YES" })}
                  onNo={() => dispatch({ type: "NO" })}
                />
              </div>
            </>
          ) : (
            <div className="mx-auto max-w-2xl space-y-4">
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={handleMicPress}
                  className="kiosk-focus-on-primary flex min-h-14 items-center gap-2 rounded-[16px] bg-[#0A3678] px-5 py-3 text-[18px] font-bold text-white"
                >
                  <Icon name="mic" size={24} />
                  <span>{t("ui.mic.idle")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddressManual((prev) => !prev)}
                  className="kiosk-focus flex min-h-14 items-center gap-2 rounded-[16px] border-2 border-[#0A3678] bg-white px-5 py-3 text-[18px] font-bold text-[#0A3678]"
                >
                  <Icon name="edit" size={22} />
                  <span>{addressFormVisible ? t("hideAddressPad") : t("useAddressPad")}</span>
                </button>
              </div>

              {addressFormVisible && (
                <form
                  className="flex flex-col gap-3 rounded-[20px] border-2 border-[#E5E7EB] bg-white p-5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (typedAddressDraft.trim().length >= 4) {
                      dispatch({ type: "SET_ADDRESS", address: typedAddressDraft.trim() });
                      setTypedAddressDraft("");
                    }
                  }}
                >
                  <label className="text-[17px] font-bold">
                    {t("typeAddressFallback")}
                    <textarea
                      rows={3}
                      value={typedAddressDraft}
                      onChange={(e) => setTypedAddressDraft(e.target.value)}
                      className="kiosk-focus mt-2 w-full rounded-[14px] border-2 border-[#0A3678] p-3 text-[19px] font-bold uppercase"
                    />
                  </label>
                  <button
                    type="submit"
                    className="kiosk-focus-on-primary min-h-14 rounded-[14px] bg-[#0A3678] px-5 py-2.5 text-[19px] font-bold text-white"
                  >
                    {t("confirmTypedAddress")}
                  </button>
                </form>
              )}
            </div>
          )}
        </StepLayout>
      );
      break;
    }

    case "summary": {
      const slipDraft = buildSlipFromState(machineState);
      activeScreen = (
        <StepLayout
          {...stepLayoutCommon}
          step={totalSteps}
          icon="summary"
          question={currentQuestion}
        >
          {txErrorBanner && (
            <div
              role="alert"
              className="mx-auto mb-4 max-w-3xl rounded-[16px] border-2 border-[#B91C1C] bg-[#FEF2F2] p-4 text-center text-[17px] font-bold text-[#B91C1C]"
            >
              {txErrorBanner}
            </div>
          )}
          {slipDraft.type === "deposit" && slipDraft.amount >= 50000 && (
            <div className="mx-auto mb-4 max-w-3xl rounded-[14px] border-2 border-[#F59E0B] bg-[#FEF3C7] p-3 text-center text-[15px] font-bold text-[#92400E]">
              PAN Card / Form 60 reminder: Cash deposits of ₹50,000 or more require PAN verification at the counter.
            </div>
          )}
          <SummaryCard
            t={t}
            data={slipDraft}
            otpVerified={Boolean(pendingOtpTokenRef.current)}
            onPrint={() => {
              const needsOtp =
                !isPreviewMode() &&
                (machineState.flowType === "withdraw" ||
                  ((machineState.flowType === "fd" || machineState.flowType === "address") &&
                    (customerSession !== null || pendingAccountIdRef.current !== undefined)));
              if (needsOtp && !pendingOtpTokenRef.current) {
                setOtpModalOpen(true);
                return;
              }
              dispatch({ type: "SUMMARY_PRINT" });
            }}
            onChange={() => dispatch({ type: "SUMMARY_CHANGE" })}
          />
        </StepLayout>
      );
      break;
    }

    case "changeSelect": {
      const changeOptions: {
        id: EditableStep;
        label: string;
        icon: "deposit" | "withdraw" | "fd" | "address" | "other";
      }[] = [
        { id: "account", label: t("accountNumber"), icon: "other" },
        { id: "name", label: t("name"), icon: "other" },
        ...(machineState.flowType !== "address"
          ? [{ id: "amount" as const, label: t("amount"), icon: "deposit" as const }]
          : []),
        ...(machineState.flowType === "deposit"
          ? [{ id: "notes" as const, label: t("notes"), icon: "withdraw" as const }]
          : []),
        ...(machineState.flowType === "fd"
          ? [{ id: "fdTenure" as const, label: t("fdTenure"), icon: "fd" as const }]
          : []),
        ...(machineState.flowType === "address"
          ? [{ id: "address" as const, label: t("newAddress"), icon: "address" as const }]
          : []),
      ];
      activeScreen = (
        <StepLayout
          {...stepLayoutCommon}
          step={totalSteps}
          icon="summary"
          question={currentQuestion}
        >
          <ChoiceButtons
            options={changeOptions}
            onChoose={(field) => dispatch({ type: "SELECT_CHANGE_FIELD", field })}
          />
        </StepLayout>
      );
      break;
    }

    case "print":
      activeScreen = (
        <section className="mx-auto flex min-h-[calc(100vh-140px)] max-w-4xl flex-col items-center justify-center px-4 py-10 text-center print:hidden">
          <span className="mic-spinner border-t-[#0A3678]!" aria-hidden="true" />
          <h1 className="mt-6 text-[30px] font-black text-[#0F172A] md:text-[40px]">
            {t("print.inProgress")}
          </h1>
        </section>
      );
      break;

    case "token":
      activeScreen = (
        <div className="space-y-6 px-4 py-6">
          <TokenScreen
            t={t}
            token={machineState.token || "—"}
            message={t(machineState.promptKey, {
              token: machineState.token || "—",
            })}
            onRestart={() => dispatch({ type: "RESTART" })}
          />
          {lastTokenSlipData && (
            <SlipPrint
              data={lastTokenSlipData}
              lang={machineState.lang}
              initialMode="qr-masked"
              showControls
              panReminder={lastPanReminder}
            />
          )}
        </div>
      );
      break;
  }

  return (
    <>
      <div
        className={`flex min-h-screen flex-col bg-[#FBF8F1] print:hidden ${
          highContrast ? "slip-saathi-hc" : ""
        }`}
      >
        <SafetyBanner
          text={machineState.safetyAlert ? t("safety.pinWarning") : t("ui.safety")}
          alert={machineState.safetyAlert}
        />

        {simulatedOffline && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-center gap-2 border-b border-[#F59E0B] bg-[#FEF3C7] px-4 py-1.5 text-center text-[13px] font-black text-[#92400E]"
          >
            <Icon name="warning" size={16} className="shrink-0" />
            <span>Offline Village Mode Active — Using Local AI &amp; Cached Audio</span>
          </div>
        )}

        <OfflineBanner
          isOnline={isOnline}
          isLocalDemo={isLocalMode()}
          hasDraft={Boolean(savedDraft && machineState.step === "start")}
          onResumeDraft={() => {
            if (!savedDraft) return;
            dispatch({ type: "SELECT_LANGUAGE", lang: savedDraft.lang });
            if (savedDraft.flowType) {
              dispatch({ type: "CHOOSE_PURPOSE", choice: savedDraft.flowType });
            }
            setSavedDraft(null);
          }}
          onDiscardDraft={() => {
            clearLocalDraft();
            setSavedDraft(null);
          }}
        />

        {chromeNoticeVisible && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-center gap-2 border-b border-[#BFDBFE] bg-[#EFF6FF] px-4 py-2 text-center text-[14px] font-bold text-[#0A3678]"
          >
            <Icon name="help" size={18} className="shrink-0" />
            <span>{t("ui.useChrome")}</span>
            <button
              type="button"
              onClick={() => setVoiceDoctorOpen(true)}
              className="rounded-[8px] border border-[#0A3678] bg-white px-2.5 py-0.5 text-[12px] font-bold text-[#0A3678]"
            >
              Open Voice Check
            </button>
          </div>
        )}

        {machineState.idleWarning && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-center gap-4 border-b-2 border-[#F59E0B] bg-white px-6 py-3 text-[18px] font-bold text-[#0F172A]"
          >
            <Icon name="clock" size={24} className="text-[#0A3678]" />
            <span>
              {t("idle.warning")}
              {idleRemainingSeconds !== null ? ` (${idleRemainingSeconds}s)` : ""}
            </span>
            <button
              type="button"
              onClick={() => dispatch({ type: "REPEAT" })}
              className="kiosk-focus-on-primary min-h-12 rounded-[14px] bg-[#0A3678] px-5 py-2 text-[16px] font-bold text-white"
            >
              {t("stillHere")}
            </button>
          </div>
        )}

        <main
          className={`flex flex-1 flex-col ${
            kioskLayout ? "w-full" : "mx-auto w-full max-w-5xl"
          }`}
        >
          {activeScreen}

          {testModeOpen && (
            <div className="mx-auto w-full max-w-4xl px-4 pb-8">
              <TestModePanel
                samples={getStepSamples(machineState)}
                onSwitchToVoice={() => {
                  setTestModeOpen(false);
                  handleMicPress();
                }}
                onSubmit={(spokenText) => {
                  setUsedTestMode(true);
                  handleSpeechInput(spokenText);
                }}
              />
            </div>
          )}
        </main>

        <KioskUtilityBar
          t={t}
          previewMode={previewMode}
          demoSmsMode={demoSmsMode}
          testModeOpen={testModeOpen}
          kioskLayout={kioskLayout}
          highContrast={highContrast}
          simulatedOffline={simulatedOffline}
          onRetryHealth={() => void retryHealth()}
          onOpenSmsInbox={() => {
            setSmsFilterMobile(undefined);
            setSmsDrawerOpen(true);
          }}
          onOpenVoiceDoctor={() => setVoiceDoctorOpen(true)}
          onToggleLayout={() => setKioskLayout((k) => !k)}
          onToggleHighContrast={() => {
            setHighContrast((prev) => {
              const next = !prev;
              try {
                window.localStorage.setItem(A11Y_HC_KEY, next ? "1" : "0");
              } catch {
                // Ignore
              }
              return next;
            });
          }}
          onToggleSimulatedOffline={() => setSimulatedOffline(!simulatedOffline)}
          onToggleTestMode={() => setTestModeOpen((open) => !open)}
          onOpenAdmin={() => navigateView("admin")}
        />
      </div>

      {printSlipData && (
        <div className="hidden print:block">
          <SlipPrint
            data={printSlipData}
            lang={machineState.lang}
            initialMode="qr-masked"
            panReminder={lastPanReminder}
          />
        </div>
      )}

      {settingsOpen && (
        <Suspense fallback={null}>
          <SettingsDialog
            value={machineState.branch}
            onSave={(settings: BranchSettings) => {
              saveBranchSettings(settings);
              dispatch({ type: "UPDATE_SETTINGS", settings });
              setSettingsOpen(false);
            }}
            onClose={() => setSettingsOpen(false)}
          />
        </Suspense>
      )}

      <VoiceConsentModal
        open={voiceConsentOpen}
        lang={machineState.lang}
        onAllow={() => {
          setVoiceConsentGranted(true);
          try {
            window.localStorage.setItem(VOICE_CONSENT_KEY, "granted");
          } catch {
            // Ignore
          }
          setVoiceConsentOpen(false);
          setTestModeOpen(false);
          turnIdRef.current += 1;
          void runListenTurn(turnIdRef.current, true);
        }}
        onUseButtons={() => {
          setVoiceConsentOpen(false);
          setForceFallbackButtons(true);
        }}
      />

      {voiceDoctorOpen && (
        <Suspense fallback={null}>
          <VoiceDoctorDrawer
            open={voiceDoctorOpen}
            lang={machineState.lang}
            voiceOutput={voiceOutputRef.current}
            onClose={() => setVoiceDoctorOpen(false)}
          />
        </Suspense>
      )}

      {/* Floating Ask Buddy button — works mid-form without clearing entered fields */}
      <button
        type="button"
        onClick={() => {
          voiceOutputRef.current?.unlock();
          setBuddyOpen(true);
        }}
        aria-label="Open Slip Saathi Buddy"
        className="kiosk-focus-on-primary fixed right-4 bottom-20 z-[60] flex min-h-12 items-center gap-2 rounded-full border-2 border-[#F59E0B] bg-[#0A3678] px-4 py-2.5 text-[14px] font-black text-white shadow-lg transition-transform hover:-translate-y-0.5 print:hidden"
      >
        <Icon name="mic" size={18} />
        <span>Ask Buddy</span>
      </button>

      {buddyOpen && (
        <Suspense fallback={null}>
          <BuddyDrawer
            open={buddyOpen}
            lang={machineState.lang}
            currentStep={machineState.step}
            activeForm={machineState.flowType ?? undefined}
            voiceOutput={voiceOutputRef.current}
            onClose={() => setBuddyOpen(false)}
            onApplySuggestion={(res) => {
              const code = res.suggestedFormCode;
              if (!code) return;
              if (code === "new_account") {
                if (machineState.step === "start") dispatch({ type: "START" });
                setPurposeSubView("register");
                return;
              }
              if (
                code === "withdraw_high" ||
                code === "fd" ||
                code === "address" ||
                code === "cheque_book" ||
                code === "nominee"
              ) {
                const matchedForm = forms.find((f) => f.code === code);
                if (matchedForm) {
                  setSelectedPermissionForm(matchedForm);
                  setPurposeSubView("permission");
                  if (machineState.step === "start" || machineState.step === "language") {
                    dispatch({ type: "SELECT_LANGUAGE", lang: machineState.lang });
                  }
                }
                return;
              }
              // Tier 1 DIRECT form navigation
              activePermissionRef.current = null;
              const targetFlow =
                code === "withdraw"
                  ? "withdraw"
                  : code === "token" || code === "help"
                    ? "other"
                    : "deposit";
              dispatch({ type: "CHOOSE_PURPOSE", choice: targetFlow });
              if (res.extracted?.amount && targetFlow !== "other") {
                dispatch({ type: "SET_AMOUNT", amount: res.extracted.amount });
              }
            }}
          />
        </Suspense>
      )}

      {otpModalOpen && (
        <Suspense fallback={null}>
          <OtpVerificationModal
            customer={customerSession}
            accountDigitsHint={accountDigits}
            demoSmsMode={demoSmsMode}
            purpose={
              machineState.flowType === "fd"
                ? "FD"
                : machineState.flowType === "address"
                  ? "ADDRESS_CHANGE"
                  : "WITHDRAW"
            }
            onVerified={(res: OtpVerifyResponse, resolved: CustomerSession) => {
              setCustomerSession(resolved);
              pendingAccountIdRef.current = resolved.accountId;
              if (
                (machineState.flowType === "withdraw" || machineState.flowType === "fd") &&
                res.availableBalance < machineState.amount
              ) {
                setOtpModalOpen(false);
                setTxErrorBanner(
                  `Insufficient balance (Available: ${formatINR(res.availableBalance)}, Requested: ${formatINR(machineState.amount)}).`,
                );
                return;
              }
              pendingOtpTokenRef.current = res.verificationToken;
              setOtpModalOpen(false);
              dispatch({ type: "SUMMARY_PRINT" });
            }}
            onCancel={() => setOtpModalOpen(false)}
            onOpenSmsInbox={() => {
              setSmsFilterMobile(undefined);
              setSmsDrawerOpen(true);
            }}
          />
        </Suspense>
      )}

      {smsDrawerOpen && (
        <Suspense fallback={null}>
          <DemoSmsDrawer
            open={smsDrawerOpen}
            initialMobile={smsFilterMobile}
            onClose={() => setSmsDrawerOpen(false)}
          />
        </Suspense>
      )}
    </>
  );
}
