import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  ApiHttpError,
  createTicket,
  getHealth,
  getStaffSession,
  isPreviewMode,
  listBranches,
  loginStaff,
  lookupCustomer,
  postMetrics,
  readPassbook,
  retryHealth,
  subscribePreviewMode,
  type OtpVerifyResponse,
} from "./api";
import {
  AccountProgress,
  AdminStaffPortal,
  AmountDisplay,
  ChoiceButtons,
  DemoSmsDrawer,
  DemoSwitcher,
  Icon,
  Keypad,
  LanguageScreen,
  NewAccountForm,
  NotesEditor,
  OtpVerificationModal,
  PassbookCapture,
  SafetyBanner,
  SettingsDialog,
  SlipPrint,
  StaffLogin,
  StartScreen,
  StepLayout,
  SummaryCard,
  TestModePanel,
  TokenScreen,
  YesNoBar,
} from "./components";
import { createTranslator } from "./i18n";
import {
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
import { getStepSamples } from "./logic/samples";
import { formatINR } from "./logic/words";
import {
  createBrowserSpeechEngine,
  POST_SPEECH_GUARD_MS,
  SpeechInputFailure,
  type ListenExpectType,
  type SpeechRecognitionEngine,
} from "./speech/input";
import { createVoiceOutput, type VoiceOutputController } from "./speech/output";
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
export * from "./components";

const VoiceLab = lazy(() => import("./pages/VoiceLab").then((mod) => ({ default: mod.VoiceLab })));
const DemoVideoPlayer = lazy(() =>
  import("./pages/DemoVideoPlayer").then((mod) => ({ default: mod.DemoVideoPlayer })),
);

const BRANCH_SETTINGS_STORAGE_KEY = "slip-saathi.branch-settings";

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
    // Ignore storage errors in private browsing
  }
  return DEFAULT_BRANCH_SETTINGS;
}

function saveBranchSettings(settings: BranchSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BRANCH_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

type AppViewMode = "kiosk" | "admin" | "lab" | "video" | "demo";

function resolvePathView(): AppViewMode {
  if (typeof window === "undefined") return "kiosk";
  const pathname = window.location.pathname;
  if (pathname === "/admin" || pathname === "/staff" || pathname === "/login") return "admin";
  if (pathname === "/lab") return "lab";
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

export default function App() {
  const [appView, setAppView] = useState<AppViewMode>(resolvePathView);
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

  const [testModeOpen, setTestModeOpen] = useState(false);
  const [usedTestMode, setUsedTestMode] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showKeypadManual, setShowKeypadManual] = useState(false);
  const [showAddressManual, setShowAddressManual] = useState(false);
  const [typedNameDraft, setTypedNameDraft] = useState("");
  const [typedAmountDraft, setTypedAmountDraft] = useState("");
  const [typedAddressDraft, setTypedAddressDraft] = useState("");
  const [printSlipData, setPrintSlipData] = useState<SlipData | null>(null);

  const [previewMode, setPreviewMode] = useState<boolean>(isPreviewMode());
  const [demoSmsMode, setDemoSmsMode] = useState<boolean>(false);
  const [smsDrawerOpen, setSmsDrawerOpen] = useState<boolean>(false);
  const [smsFilterMobile, setSmsFilterMobile] = useState<string | undefined>();

  // Banking & Customer Lookup / Onboarding / OTP state
  const [branches, setBranches] = useState<BankBranch[]>([]);
  const [customerSession, setCustomerSession] = useState<CustomerSession | null>(null);
  const [lookupInput, setLookupInput] = useState("");
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState<string | undefined>();
  const [registerMode, setRegisterMode] = useState(false);

  const [otpModalOpen, setOtpModalOpen] = useState(false);
  const [txErrorBanner, setTxErrorBanner] = useState<string | undefined>();
  const pendingOtpTokenRef = useRef<string | undefined>(undefined);
  const pendingAccountIdRef = useRef<number | undefined>(undefined);

  // Unified Personnel Portal (/admin & /staff) JWT session state
  const [staffSession, setStaffSession] = useState<StaffSession | null>(null);
  const [staffLoginError, setStaffLoginError] = useState<string | undefined>();
  const [staffLoginBusy, setStaffLoginBusy] = useState(false);

  const sessionStartMsRef = useRef<number>(Date.now());
  const lastActivityMsRef = useRef<number>(Date.now());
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
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    document.documentElement.lang = machineState.lang;
  }, [machineState.lang]);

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
    void getStaffSession().then((sess) => {
      if (sess) setStaffSession(sess);
    });

    const engine = speechEngineRef.current;
    if (!engine || !engine.isSupported) {
      setChromeNoticeVisible(true);
      setTestModeOpen(true);
      setForceFallbackButtons(true);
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
      if (!engine || !output || !engine.isSupported || micBlockedRef.current) {
        return;
      }

      const snapshot = stateRef.current;
      const { expect, digitsNeeded } = resolveListenExpect(snapshot);
      if (!expect) return;

      // Wait until audio finishes + 250 ms post-speech guard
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
              lastActivityMsRef.current = Date.now();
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
            setTestModeOpen(true);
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
          let createdToken: string | undefined;
          if (ticketEffect && ticketEffect.type === "CREATE_TICKET") {
            try {
              const idemKey =
                typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
                  ? crypto.randomUUID()
                  : `${Date.now()}-${Math.random()}`;
              const otpTok = pendingOtpTokenRef.current;
              const accId = pendingAccountIdRef.current ?? customerSession?.accountId;
              pendingOtpTokenRef.current = undefined;
              const res = await createTicket(
                {
                  ...ticketEffect.payload,
                  accountId: accId,
                  otpVerificationToken: otpTok,
                  fdTenure: printEffect.slip.fdTenure,
                  newAddress: printEffect.slip.newAddress,
                },
                idemKey,
              );
              createdToken = res.token;
              setTxErrorBanner(undefined);
            } catch (err) {
              createdToken = undefined;
              if (err instanceof ApiHttpError) {
                setTxErrorBanner(err.serverMessage || err.code);
              }
            }
          }

          const finalSlip: SlipData = {
            ...printEffect.slip,
            token: createdToken,
          };
          setPrintSlipData(finalSlip);

          window.setTimeout(() => {
            try {
              window.print();
            } catch {
              // Ignore sandbox print dialog restrictions
            }
            window.setTimeout(() => setPrintSlipData(null), 30000);
            dispatchRef.current({
              type: "PRINT_COMPLETED",
              token: createdToken,
            });
          }, 120);
        })();
        return;
      }

      if (ticketEffect && ticketEffect.type === "CREATE_TICKET") {
        void (async () => {
          try {
            const res = await createTicket(ticketEffect.payload);
            dispatchRef.current({ type: "TICKET_CREATED", token: res.token });
          } catch {
            // Leave token empty if server fails
          }
        })();
      }

      // V2 Turn-taking: speak question -> audio ends -> 250 ms -> short beep -> listen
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
          if (expect && !testModeOpen) {
            await runListenTurn(myTurnId, true);
          } else {
            setMicState("idle");
          }
        })();
      } else {
        setMicState((prev) => (prev === "processing" ? "idle" : prev));
      }
    },
    [runListenTurn, testModeOpen, usedTestMode],
  );

  const dispatch = useCallback(
    (event: MachineEvent) => {
      turnIdRef.current += 1;
      const myTurnId = turnIdRef.current;

      if (event.type !== "IDLE_TICK" && event.type !== "IDLE_WARN" && event.type !== "IDLE_CLEAR") {
        lastActivityMsRef.current = Date.now();
        voiceOutputRef.current?.unlock();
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
        setCustomerSession(null);
        setLookupInput("");
        setLookupError(undefined);
        setRegisterMode(false);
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

  // 45s idle warn & 60s idle clear — paused while the app is speaking!
  useEffect(() => {
    if (appView !== "kiosk") return undefined;

    const resetIdle = () => {
      lastActivityMsRef.current = Date.now();
      voiceOutputRef.current?.unlock();
    };
    window.addEventListener("pointerdown", resetIdle);
    window.addEventListener("keydown", resetIdle);

    const timer = window.setInterval(() => {
      if (stateRef.current.step === "start" || voiceOutputRef.current?.isPlaying) {
        lastActivityMsRef.current = Date.now();
        return;
      }
      const elapsedSeconds = Math.floor((Date.now() - lastActivityMsRef.current) / 1000);
      if (elapsedSeconds >= 45) {
        dispatch({ type: "IDLE_TICK", elapsedSeconds });
      }
    }, 1000);

    return () => {
      window.removeEventListener("pointerdown", resetIdle);
      window.removeEventListener("keydown", resetIdle);
      window.clearInterval(timer);
    };
  }, [appView, dispatch]);

  // Tapping the mic while the app is speaking stops the voice and starts listening
  const handleMicPress = useCallback(() => {
    lastActivityMsRef.current = Date.now();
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
      setTestModeOpen(true);
      setForceFallbackButtons(true);
      setMicState("error");
      setVoiceErrorKey("ui.useChrome");
      return;
    }

    setVoiceErrorKey(undefined);
    micBlockedRef.current = false;
    void runListenTurn(myTurnId, true);
  }, [runListenTurn]);

  const runPassbookScan = useCallback(
    async (getJpegBase64: () => Promise<string>) => {
      dispatch({ type: "PASSBOOK_BUSY" });
      try {
        const imageBase64 = await getJpegBase64();
        const scanned = await readPassbook(imageBase64, "image/jpeg");
        if (!isPreviewMode() && scanned.accountNumber) {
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

  // Unlinked engineering /lab page
  if (appView === "lab") {
    return (
      <Suspense
        fallback={
          <main className="flex min-h-screen items-center justify-center bg-[#FFFBF5] text-[24px] font-bold text-[#0B3D91]">
            Loading Voice Lab…
          </main>
        }
      >
        <VoiceLab />
      </Suspense>
    );
  }

  // Unlinked 16:9 product demo video player (/video)
  if (appView === "video") {
    return (
      <Suspense
        fallback={
          <main className="flex min-h-screen items-center justify-center bg-[#111827] text-[24px] font-bold text-white">
            Loading demo player…
          </main>
        }
      >
        <DemoVideoPlayer onExit={() => navigateView("kiosk")} />
      </Suspense>
    );
  }

  if (appView === "demo") {
    return (
      <>
        <div className="fixed top-3 left-3 z-50 print:hidden">
          <button
            type="button"
            onClick={() => navigateView("kiosk")}
            className="kiosk-focus min-h-16 rounded-[20px] border-2 border-[#0B3D91] bg-white px-5 py-3 text-[20px] font-bold text-[#0B3D91] shadow-md"
          >
            ← Live Kiosk
          </button>
        </div>
        <DemoSwitcher />
      </>
    );
  }

  if (appView === "admin") {
    return (
      <div className="relative min-h-screen">
        {!staffSession ? (
          <>
            <div className="fixed top-4 left-4 z-50 print:hidden">
              <button
                type="button"
                onClick={() => navigateView("kiosk")}
                className="kiosk-focus min-h-14 rounded-[18px] border-2 border-[#0B3D91] bg-white px-5 py-2.5 text-[18px] font-bold text-[#0B3D91] shadow-md"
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
                  .then((session) => {
                    setStaffSession(session);
                  })
                  .catch((err) => {
                    if (err instanceof ApiHttpError) {
                      setStaffLoginError(err.serverMessage || err.code);
                    } else {
                      setStaffLoginError("Unable to reach Java banking server.");
                    }
                  })
                  .finally(() => setStaffLoginBusy(false));
              }}
            />
          </>
        ) : (
          <AdminStaffPortal
            session={staffSession}
            onLogout={() => setStaffSession(null)}
            onBackToKiosk={() => navigateView("kiosk")}
            onOpenSmsInbox={() => {
              setSmsFilterMobile(undefined);
              setSmsDrawerOpen(true);
            }}
          />
        )}
        <DemoSmsDrawer
          open={smsDrawerOpen}
          initialMobile={smsFilterMobile}
          onClose={() => setSmsDrawerOpen(false)}
        />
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

  let activeScreen: ReactNode;

  switch (machineState.step) {
    case "start":
      activeScreen = (
        <StartScreen
          title={t("appName")}
          buttonLabel={t("tapToBegin")}
          helperText={t("ui.startHint")}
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
          onSelect={(lang) => dispatch({ type: "SELECT_LANGUAGE", lang })}
        />
      );
      break;

    case "purpose":
      activeScreen = (
        <StepLayout {...stepLayoutCommon} step={1} icon="purpose" question={currentQuestion}>
          {registerMode ? (
            <NewAccountForm
              branches={branches}
              defaultBranchCode={machineState.branch.branchCode}
              lang={machineState.lang}
              onCancel={() => setRegisterMode(false)}
              onOpenSmsInbox={(mob) => {
                setSmsFilterMobile(mob);
                setSmsDrawerOpen(true);
              }}
            />
          ) : (
            <div className="mx-auto w-full max-w-5xl space-y-6">
              {/* Sub-Office selector + Existing User Lookup / New User Onboarding */}
              <div className="grid grid-cols-1 gap-4 rounded-[22px] border-2 border-[#DBEAFE] bg-white p-5 lg:grid-cols-[1.2fr_1fr]">
                <div>
                  <p className="text-[18px] font-black text-[#0B3D91]">
                    Existing Customer? Fetch by Account No. or Mobile No.
                  </p>
                  <p className="text-[15px] font-medium text-[#4B5563]">
                    Instant lookup skips typing all 12 digits again. (Demo: <code>9848011223</code> or <code>123456784521</code>)
                  </p>

                  {customerSession ? (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[16px] border-2 border-[#15803D] bg-[#F0FDF4] p-3.5">
                      <div>
                        <p className="text-[18px] font-black text-[#15803D]">
                          {customerSession.maskedName} • {customerSession.maskedAccount}
                        </p>
                        <p className="text-[15px] font-semibold text-[#374151]">
                          {customerSession.branchName} • Status: <strong>{customerSession.status}</strong> • Mobile: {customerSession.maskedMobile}
                        </p>
                        {customerSession.status !== "ACTIVE" && (
                          <p className="mt-1 text-[15px] font-bold text-[#B91C1C]">
                            Account is pending Manager / Sub-Manager KYC verification.
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setCustomerSession(null);
                          pendingAccountIdRef.current = undefined;
                          setLookupInput("");
                        }}
                        className="rounded-[12px] border border-[#374151] bg-white px-3 py-1.5 text-[15px] font-bold"
                      >
                        Switch Customer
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
                            if (found.status === "ACTIVE") {
                              void voiceOutputRef.current?.speak(machineState.lang, "purpose.ask");
                            }
                          })
                          .catch((err) => {
                            setLookupError(
                              err instanceof ApiHttpError ? err.serverMessage || err.code : "Account not found.",
                            );
                          })
                          .finally(() => setLookupBusy(false));
                      }}
                      className="mt-2 flex flex-wrap gap-2"
                    >
                      <input
                        type="text"
                        value={lookupInput}
                        onChange={(e) => setLookupInput(e.target.value)}
                        placeholder="10-digit mobile or 12-digit account"
                        className="kiosk-focus min-h-13 flex-1 rounded-[14px] border-2 border-[#0B3D91] px-4 text-[18px] font-bold"
                      />
                      <button
                        type="submit"
                        disabled={lookupBusy || lookupInput.trim().length < 10}
                        className="kiosk-focus-on-primary min-h-13 rounded-[14px] bg-[#0B3D91] px-5 py-2 text-[18px] font-bold text-white disabled:opacity-50"
                      >
                        {lookupBusy ? "Checking…" : "Fetch Details"}
                      </button>
                    </form>
                  )}

                  {lookupError && (
                    <p role="alert" className="mt-2 text-[16px] font-bold text-[#B91C1C]">
                      {lookupError}
                    </p>
                  )}
                </div>

                <div className="flex flex-col justify-between gap-3 border-t-2 border-[#E5E7EB] pt-3 lg:border-t-0 lg:border-l-2 lg:pt-0 lg:pl-4">
                  <div>
                    <label className="block text-[16px] font-bold text-[#374151]">
                      Sub-Office / Branch
                      <select
                        value={machineState.branch.branchCode}
                        onChange={(e) => {
                          const found = branches.find((b) => b.code === e.target.value);
                          if (found) {
                            const updated: BranchSettings = {
                              bankName: found.name,
                              branchName: found.branchName,
                              branchCode: found.code,
                              accountLength: found.accountLength,
                            };
                            saveBranchSettings(updated);
                            dispatch({ type: "UPDATE_SETTINGS", settings: updated });
                          }
                        }}
                        className="mt-1 min-h-12 w-full rounded-[12px] border-2 border-[#94A3B8] px-3 text-[16px] font-bold"
                      >
                        {(branches.length > 0
                          ? branches
                          : [
                              {
                                code: machineState.branch.branchCode,
                                name: machineState.branch.bankName,
                                branchName: machineState.branch.branchName,
                              },
                            ]
                        ).map((b) => (
                          <option key={b.code} value={b.code}>
                            {b.name} — {b.branchName} ({b.code})
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <button
                    type="button"
                    onClick={() => setRegisterMode(true)}
                    className="kiosk-focus flex min-h-14 items-center justify-center gap-2 rounded-[16px] border-2 border-[#F59E0B] bg-[#FEF3C7] px-4 py-2.5 text-[18px] font-black text-[#92400E] hover:bg-[#FDE68A]"
                  >
                    <Icon name="name" size={24} />
                    <span>New Customer? Open Bank Account</span>
                  </button>
                </div>
              </div>

              <ChoiceButtons
                options={[
                  { id: "deposit", label: t("choiceDeposit"), icon: "deposit" },
                  { id: "withdraw", label: `${t("choiceWithdraw")} (OTP)`, icon: "withdraw" },
                  { id: "fd", label: t("choiceFd"), icon: "fd" },
                  { id: "address", label: t("choiceAddress"), icon: "address" },
                  { id: "other", label: t("choiceOther"), icon: "other" },
                ]}
                onChoose={(choice) => {
                  if (customerSession && customerSession.status !== "ACTIVE" && choice !== "other") {
                    setLookupError("Your new account is still PENDING_VERIFICATION by Manager/Sub-Manager.");
                    return;
                  }
                  dispatch({ type: "CHOOSE_PURPOSE", choice });
                }}
              />

              <section
                aria-label={t("comingSoonHeading")}
                className="mx-auto w-full max-w-5xl rounded-[20px] border-2 border-dashed border-[#CBD5E1] bg-white/70 p-5"
              >
                <p className="mb-3 flex items-center gap-2 text-[20px] font-bold text-[#4B5563]">
                  <Icon name="clock" size={22} className="shrink-0 text-[#0B3D91]" />
                  <span>{t("comingSoonHeading")}</span>
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    t("comingPassbook"),
                    t("comingNominee"),
                    t("comingCheque"),
                    t("comingKyc"),
                  ].map((serviceLabel) => (
                    <div
                      key={serviceLabel}
                      aria-disabled="true"
                      className="flex flex-col justify-between gap-2 rounded-[16px] border border-[#E5E7EB] bg-[#F8FAFC] p-4 opacity-80"
                    >
                      <span className="text-[20px] font-bold leading-snug text-[#374151]">
                        {serviceLabel}
                      </span>
                      <span className="inline-flex w-fit items-center rounded-full border border-[#F59E0B] bg-[#FEF3C7] px-3 py-0.5 text-[15px] font-bold text-[#92400E]">
                        {t("comingSoon")}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}
        </StepLayout>
      );
      break;

    case "helpProblem":
      activeScreen = (
        <StepLayout {...stepLayoutCommon} step={2} icon="help" question={currentQuestion}>
          {showFallbackControls && (
            <div className="mx-auto max-w-2xl space-y-4">
              <ChoiceButtons
                options={[
                  { id: "Passbook update", label: t("showPassbook"), icon: "other" },
                  { id: "Pension inquiry", label: "Pension", icon: "other" },
                  { id: "Counter assistance", label: t("callStaff"), icon: "other" },
                ]}
                onChoose={(problemText) => handleSpeechInput(problemText)}
              />
            </div>
          )}
        </StepLayout>
      );
      break;

    case "helpConfirm":
      activeScreen = (
        <StepLayout {...stepLayoutCommon} step={3} icon="help" question={currentQuestion}>
          <div className="mx-auto mb-6 max-w-2xl rounded-[20px] border-2 border-[#E5E7EB] bg-white p-6 text-center text-[26px] font-bold text-[#0B3D91]">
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

          <div className="mx-auto mt-8 flex max-w-3xl flex-wrap justify-center gap-4">
            <button
              type="button"
              onClick={handleMicPress}
              className="kiosk-focus-on-primary flex min-h-16 items-center justify-center gap-3 rounded-[20px] border-2 border-[#0B3D91] bg-[#0B3D91] px-6 py-4 text-[20px] font-bold text-white hover:bg-[#082f70]"
            >
              <Icon name="mic" size={28} />
              <span>{t("sayNumber")}</span>
            </button>

            <button
              type="button"
              onClick={() => dispatch({ type: "OPEN_PASSBOOK" })}
              className="kiosk-focus flex min-h-16 items-center justify-center gap-3 rounded-[20px] border-2 border-[#0B3D91] bg-white px-6 py-4 text-[20px] font-bold text-[#0B3D91] hover:bg-[#EFF6FF]"
            >
              <Icon name="passbook" size={28} />
              <span>{t("showPassbook")}</span>
            </button>

            <button
              type="button"
              aria-expanded={keypadVisible}
              onClick={() => setShowKeypadManual((prev) => !prev)}
              className="kiosk-focus flex min-h-16 items-center justify-center gap-3 rounded-[20px] border-2 border-[#0B3D91] bg-white px-6 py-4 text-[20px] font-bold text-[#0B3D91] hover:bg-[#EFF6FF]"
            >
              <Icon name="keypad" size={28} />
              <span>{keypadVisible ? t("hideNumberPad") : t("useNumberPad")}</span>
            </button>

            {machineState.branch.accountLength === null && canFinish && (
              <button
                type="button"
                onClick={() => dispatch({ type: "ACCOUNT_DONE" })}
                className="kiosk-focus-on-primary flex min-h-16 items-center justify-center gap-3 rounded-[20px] border-2 border-[#15803D] bg-[#15803D] px-6 py-4 text-[20px] font-bold text-white hover:bg-[#166534]"
              >
                <Icon name="check" size={28} />
                <span>{t("finishAccount")}</span>
              </button>
            )}
          </div>

          {keypadVisible && (
            <div className="mt-6">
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
              void runPassbookScan(() => resizePassbookBlobToJpegBase64(blob));
            }}
            onUseSample={() => {
              void runPassbookScan(() => renderSamplePassbookToJpegBase64());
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
            <div className="mx-auto mb-8 max-w-3xl space-y-3 rounded-[20px] border-2 border-[#E5E7EB] bg-white px-6 py-7 text-center">
              <p className="break-words text-[36px] font-black uppercase leading-tight text-[#0B3D91] md:text-[48px]">
                {machineState.pendingPassbook.name}
              </p>
              <p className="text-[28px] font-bold tracking-wider text-[#111827]">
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
              <div className="mx-auto max-w-3xl rounded-[20px] border-2 border-[#E5E7EB] bg-white px-6 py-8 text-center">
                <p className="break-words text-[44px] font-black uppercase leading-tight tracking-wide text-[#0B3D91] md:text-[64px]">
                  {machineState.pendingName}
                </p>
              </div>
              <div className="mt-8">
                <YesNoBar
                  yesLabel={t("yes")}
                  noLabel={t("no")}
                  onYes={() => dispatch({ type: "YES" })}
                  onNo={() => dispatch({ type: "NO" })}
                />
              </div>
            </>
          ) : (
            showFallbackControls && (
              <form
                className="mx-auto flex max-w-xl flex-col gap-4 rounded-[20px] border-2 border-[#E5E7EB] bg-white p-6"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (typedNameDraft.trim()) {
                    handleSpeechInput(typedNameDraft.trim());
                    setTypedNameDraft("");
                  }
                }}
              >
                <label className="text-[20px] font-bold">
                  {t("typeNameFallback")}
                  <input
                    type="text"
                    value={typedNameDraft}
                    onChange={(e) => setTypedNameDraft(e.target.value)}
                    className="kiosk-focus mt-2 min-h-16 w-full rounded-[20px] border-2 border-[#0B3D91] px-4 text-[24px] font-bold uppercase"
                  />
                </label>
                <button
                  type="submit"
                  className="kiosk-focus-on-primary min-h-16 rounded-[20px] bg-[#0B3D91] px-6 py-3 text-[20px] font-bold text-white"
                >
                  {t("confirmTypedName")}
                </button>
              </form>
            )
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
              <div className="mt-8">
                <YesNoBar
                  yesLabel={t("yes")}
                  noLabel={t("no")}
                  onYes={() => dispatch({ type: "YES" })}
                  onNo={() => dispatch({ type: "NO" })}
                />
              </div>
            </>
          ) : (
            showFallbackControls && (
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
            )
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
            <div className="mx-auto mt-6 grid max-w-3xl grid-cols-1 gap-4 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => dispatch({ type: "NOTES_RESET" })}
                className="kiosk-focus flex min-h-20 items-center justify-center gap-3 rounded-[20px] border-2 border-[#B91C1C] bg-white px-6 py-4 text-[22px] font-bold text-[#B91C1C] hover:bg-[#FEF2F2]"
              >
                <Icon name="repeat" size={28} className="shrink-0" />
                <span className="break-words">{t("notesResetBtn")}</span>
              </button>

              {notesTotal > 0 && (
                <button
                  type="button"
                  onClick={() => dispatch({ type: "NOTES_USE_TOTAL" })}
                  className="kiosk-focus-on-primary flex min-h-20 items-center justify-center gap-3 rounded-[20px] border-2 border-[#0B3D91] bg-[#0B3D91] px-6 py-4 text-[22px] font-bold text-white hover:bg-[#082f70]"
                >
                  <Icon name="check" size={28} className="shrink-0" />
                  <span className="break-words">
                    {t("notesUseTotalBtn", {
                      total: formatINR(notesTotal),
                    })}
                  </span>
                </button>
              )}
            </div>
          ) : (
            notesTotal > 0 && (
              <div className="mx-auto mt-6 flex max-w-3xl justify-center">
                <button
                  type="button"
                  onClick={() => dispatch({ type: "NOTES_DONE" })}
                  className="kiosk-focus-on-primary flex min-h-16 items-center justify-center gap-3 rounded-[20px] border-2 border-[#15803D] bg-[#15803D] px-8 py-4 text-[22px] font-bold text-white hover:bg-[#166534]"
                >
                  <Icon name="check" size={28} />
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
          <div className="mx-auto grid w-full max-w-4xl grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
                className="kiosk-focus flex min-h-24 items-center justify-center gap-3 rounded-[20px] border-2 border-[#0B3D91] bg-white px-6 py-5 text-[26px] font-bold text-[#0B3D91] hover:bg-[#EFF6FF]"
              >
                <Icon name="clock" size={28} className="shrink-0" />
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
              <div className="mx-auto max-w-3xl rounded-[20px] border-2 border-[#E5E7EB] bg-white px-6 py-8 text-center">
                <p className="break-words text-[28px] font-black uppercase leading-snug text-[#0B3D91] md:text-[34px]">
                  {machineState.pendingAddress}
                </p>
              </div>
              <div className="mt-8">
                <YesNoBar
                  yesLabel={t("yes")}
                  noLabel={t("no")}
                  onYes={() => dispatch({ type: "YES" })}
                  onNo={() => dispatch({ type: "NO" })}
                />
              </div>
            </>
          ) : (
            <div className="mx-auto max-w-2xl space-y-6">
              <div className="flex flex-wrap justify-center gap-4">
                <button
                  type="button"
                  onClick={handleMicPress}
                  className="kiosk-focus-on-primary flex min-h-16 items-center justify-center gap-3 rounded-[20px] border-2 border-[#0B3D91] bg-[#0B3D91] px-6 py-4 text-[20px] font-bold text-white hover:bg-[#082f70]"
                >
                  <Icon name="mic" size={28} />
                  <span>{t("ui.mic.idle")}</span>
                </button>

                <button
                  type="button"
                  aria-expanded={addressFormVisible}
                  onClick={() => setShowAddressManual((prev) => !prev)}
                  className="kiosk-focus flex min-h-16 items-center justify-center gap-3 rounded-[20px] border-2 border-[#0B3D91] bg-white px-6 py-4 text-[20px] font-bold text-[#0B3D91] hover:bg-[#EFF6FF]"
                >
                  <Icon name="edit" size={26} />
                  <span>{addressFormVisible ? t("hideAddressPad") : t("useAddressPad")}</span>
                </button>
              </div>

              {addressFormVisible && (
                <form
                  className="flex flex-col gap-4 rounded-[20px] border-2 border-[#E5E7EB] bg-white p-6"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (typedAddressDraft.trim().length >= 4) {
                      dispatch({ type: "SET_ADDRESS", address: typedAddressDraft.trim() });
                      setTypedAddressDraft("");
                    }
                  }}
                >
                  <label className="text-[20px] font-bold text-[#111827]">
                    {t("typeAddressFallback")}
                    <textarea
                      rows={3}
                      value={typedAddressDraft}
                      onChange={(e) => setTypedAddressDraft(e.target.value)}
                      className="kiosk-focus mt-2 w-full rounded-[20px] border-2 border-[#0B3D91] p-4 text-[22px] font-bold uppercase"
                    />
                  </label>
                  <button
                    type="submit"
                    className="kiosk-focus-on-primary min-h-16 rounded-[20px] bg-[#0B3D91] px-6 py-3 text-[22px] font-bold text-white"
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

    case "summary":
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
              className="mx-auto mb-4 max-w-3xl rounded-[16px] border-2 border-[#B91C1C] bg-[#FEF2F2] p-4 text-center text-[20px] font-bold text-[#B91C1C]"
            >
              {txErrorBanner}
            </div>
          )}
          <SummaryCard
            t={t}
            data={buildSlipFromState(machineState)}
            onPrint={() => {
              const needsOtp =
                !previewMode &&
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
        <section className="mx-auto flex min-h-[calc(100vh-64px)] max-w-4xl flex-col items-center justify-center px-4 py-10 text-center print:hidden">
          <span className="mic-spinner border-t-[#0B3D91]!" aria-hidden="true" />
          <h1 className="mt-6 text-[36px] font-bold text-[#111827] md:text-[48px]">
            {t("print.inProgress")}
          </h1>
        </section>
      );
      break;

    case "token":
      activeScreen = (
        <TokenScreen
          t={t}
          token={machineState.token || "—"}
          message={t(machineState.promptKey, {
            token: machineState.token || "—",
          })}
          onRestart={() => dispatch({ type: "RESTART" })}
        />
      );
      break;
  }

  // Note: /lab is intentionally NOT linked from customer screens per V3 spec.
  return (
    <>
      <div className="flex min-h-screen flex-col bg-[#FFFBF5] pb-24 print:hidden">
        <SafetyBanner text={machineState.safetyAlert ? t("safety.pinWarning") : t("ui.safety")} />

        <div className="border-b border-[#E5E7EB] bg-white px-4 py-2 text-center text-[20px] font-semibold text-[#4B5563]">
          {t("ui.demoOnly")}
        </div>

        {chromeNoticeVisible && (
          <div
            role="status"
            className="flex items-center justify-center gap-3 border-b-2 border-[#0B3D91] bg-[#EFF6FF] px-6 py-3 text-center text-[20px] font-bold text-[#0B3D91]"
          >
            <Icon name="help" size={26} className="shrink-0" />
            <span>{t("ui.useChrome")}</span>
          </div>
        )}

        {machineState.idleWarning && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-center gap-4 border-b-2 border-[#F59E0B] bg-white px-6 py-4 text-[22px] font-bold text-[#111827]"
          >
            <Icon name="clock" size={28} className="text-[#0B3D91]" />
            <span>{t("idle.warning")}</span>
            <button
              type="button"
              onClick={() => dispatch({ type: "REPEAT" })}
              className="kiosk-focus-on-primary min-h-16 rounded-[20px] bg-[#0B3D91] px-6 py-3 text-[20px] font-bold text-white"
            >
              {t("stillHere")}
            </button>
          </div>
        )}

        {activeScreen}

        {testModeOpen && (
          <div className="mx-auto w-full max-w-4xl px-4 pb-28">
            <TestModePanel
              samples={getStepSamples(machineState)}
              onSubmit={(spokenText) => {
                setUsedTestMode(true);
                handleSpeechInput(spokenText);
              }}
            />
          </div>
        )}
      </div>

      {printSlipData && (
        <div className="hidden print:block">
          <SlipPrint data={printSlipData} />
        </div>
      )}

      {settingsOpen && (
        <SettingsDialog
          value={machineState.branch}
          onSave={(settings: BranchSettings) => {
            saveBranchSettings(settings);
            dispatch({ type: "UPDATE_SETTINGS", settings });
            setSettingsOpen(false);
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      <div className="fixed bottom-3 left-3 z-50 flex flex-wrap items-center gap-2 print:hidden">
        {previewMode && (
          <div
            role="status"
            className="flex flex-wrap items-center gap-2 rounded-[20px] border-2 border-[#0B3D91] bg-white px-4 py-2 text-[18px] font-bold text-[#0B3D91] shadow-md"
          >
            <Icon name="warning" size={20} className="shrink-0" />
            <span>{t("ui.previewNoServer")}</span>
            <button
              type="button"
              onClick={() => void retryHealth()}
              className="kiosk-focus rounded-[12px] border border-[#0B3D91] bg-[#EFF6FF] px-3 py-1 text-[16px] font-bold text-[#0B3D91] hover:bg-[#DBEAFE]"
            >
              Retry
            </button>
          </div>
        )}

        {demoSmsMode && (
          <button
            type="button"
            onClick={() => {
              setSmsFilterMobile(undefined);
              setSmsDrawerOpen(true);
            }}
            className="kiosk-focus flex min-h-14 items-center gap-2 rounded-[18px] border-2 border-[#F59E0B] bg-[#FEF3C7] px-4 py-2 text-[18px] font-bold text-[#92400E] shadow-md"
          >
            <Icon name="phone" size={20} />
            <span>Demo SMS Inbox</span>
          </button>
        )}
      </div>

      {otpModalOpen && (
        <OtpVerificationModal
          customer={customerSession}
          accountDigitsHint={accountDigits}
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
                `Insufficient balance (Available: ${formatINR(res.availableBalance)}, Requested: ${formatINR(machineState.amount)}). Please lower the amount.`,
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
      )}

      <DemoSmsDrawer
        open={smsDrawerOpen}
        initialMobile={smsFilterMobile}
        onClose={() => setSmsDrawerOpen(false)}
      />

      <div className="fixed right-3 bottom-3 z-50 flex flex-wrap items-center gap-2 print:hidden">
        <button
          type="button"
          onClick={() => setTestModeOpen((open) => !open)}
          className="kiosk-focus-on-primary flex min-h-16 items-center gap-2 rounded-[20px] border-[3px] border-[#F59E0B] bg-[#0B3D91] px-4 py-2.5 text-[20px] font-bold text-white shadow-md"
        >
          <Icon name="mic" size={22} />
          <span>{testModeOpen ? t("closeTestModeBtn") : t("testModeBtn")}</span>
        </button>

        <button
          type="button"
          onClick={() => navigateView("admin")}
          className="kiosk-focus flex min-h-16 items-center gap-2 rounded-[20px] border-2 border-[#0B3D91] bg-white px-4 py-2.5 text-[20px] font-bold text-[#0B3D91] shadow-md"
        >
          <Icon name="staff" size={22} />
          <span>Bank Portal (/admin)</span>
        </button>
      </div>
    </>
  );
}
