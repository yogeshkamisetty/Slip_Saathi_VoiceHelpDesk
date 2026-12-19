import { useCallback, useEffect, useRef, useState } from "react";
import { detectMessageLang } from "../../../shared/buddyHandler";
import { askSlipSaathiBuddy } from "../../buddy/buddyRouter";
import { FORM_ACTION_LABELS } from "../../buddy/localBuddy";
import { scrubBuddyInput } from "../../buddy/privacyScrubber";
import type {
  BuddyChatMessage,
  BuddyHistoryTurn,
  BuddyLang,
  BuddyResponsePayload,
} from "../../buddy/types";
import {
  isSimulatedOffline,
  setSimulatedOffline,
  subscribeSimulatedOffline,
} from "../../data/offlineMode";
import { recordPrivacySafetyBlock } from "../../data/safetyMetrics";
import { Icon } from "../../components/Icon";
import {
  isMediaRecorderSupported,
  startAiAudioRecording,
  type ActiveAiRecorder,
} from "../../speech/aiRecorder";
import {
  createBrowserSpeechEngine,
  SpeechInputFailure,
  type SpeechRecognitionEngine,
} from "../../speech/input";
import { POST_SPEECH_GUARD_MS, type VoiceOutputController } from "../../speech/output";
import type { Lang } from "../../types";

const BUDDY_TTS_MODE_KEY = "slip-saathi.buddy-tts-mode";
const BUDDY_VOICE_LANG_KEY = "slip-saathi.buddyVoiceLang";
const AI_MIC_CONSENT_KEY = "slip-saathi.aiMicConsent";

export type BuddyVoiceChoice = "auto" | "en" | "te" | "hi";

export interface BuddyDrawerProps {
  open: boolean;
  lang: Lang;
  currentStep: string;
  activeForm?: string;
  voiceOutput: VoiceOutputController | null;
  onClose: () => void;
  onApplySuggestion: (res: BuddyResponsePayload) => void;
}

function toBuddyLang(lang: Lang): BuddyLang {
  return lang === "hi" || lang === "te" ? lang : "en";
}

function loadBuddyTtsPreference(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(BUDDY_TTS_MODE_KEY) === "elevenlabs";
  } catch {
    return false;
  }
}

function loadPinnedVoiceLang(): BuddyVoiceChoice | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(BUDDY_VOICE_LANG_KEY);
    if (raw === "auto" || raw === "en" || raw === "te" || raw === "hi") return raw;
  } catch {
    // Ignore
  }
  return null;
}

function loadAiMicConsent(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(AI_MIC_CONSENT_KEY) === "1";
  } catch {
    return false;
  }
}

const VOICE_PILLS: Array<{ id: BuddyVoiceChoice; label: string; locale: string }> = [
  { id: "auto", label: "Auto", locale: "AI Mic" },
  { id: "en", label: "EN", locale: "en-IN" },
  { id: "te", label: "తెలుగు", locale: "te-IN" },
  { id: "hi", label: "हिन्दी", locale: "hi-IN" },
];

function listeningStatusLabel(choice: BuddyVoiceChoice, isAiRecording: boolean): string {
  if (isAiRecording || choice === "auto") return "Recording Auto (AI Mic) — tap to stop…";
  if (choice === "te") return "Listening in తెలుగు (te-IN)…";
  if (choice === "hi") return "Listening in हिन्दी (hi-IN)…";
  return "Listening in English (en-IN)…";
}

function langNotSupportedMessage(choice: BuddyVoiceChoice): string {
  if (choice === "te") {
    return "Telugu voice input isn't supported in this browser — tap Auto (AI Mic) or type in Telugu.";
  }
  if (choice === "hi") {
    return "Hindi voice input isn't supported in this browser — tap Auto (AI Mic) or type in Hindi.";
  }
  return "Voice input isn't supported in this browser — tap Auto (AI Mic) or type your message.";
}

const WELCOME_TEXT: Record<BuddyLang, string> = {
  en: "Hi! I am Slip Saathi Buddy. Ask me anything about deposits, withdrawals, FD, permissions, or xerox/print steps — your entered details stay safe.",
  hi: "नमस्ते! मैं स्लिप साथी बडी हूँ। जमा, निकासी, FD, अनुमति या प्रिंट के बारे में कुछ भी पूछें — आपका भरा डेटा सुरक्षित रहेगा।",
  te: "నమస్కారం! నేను స్లిప్ సాథీ బడీ. జమ, ఉపసంహరణ, FD, అనుమతి లేదా ప్రింట్ గురించి ఏదైనా అడగండి — మీ వివరాలు సురక్షితంగా ఉంటాయి.",
};

export function BuddyDrawer({
  open,
  lang,
  currentStep,
  activeForm,
  voiceOutput,
  onClose,
  onApplySuggestion,
}: BuddyDrawerProps) {
  const uiBuddyLang = toBuddyLang(lang);
  const [messages, setMessages] = useState<BuddyChatMessage[]>(() => [
    {
      id: "welcome",
      role: "buddy",
      text: WELCOME_TEXT[uiBuddyLang],
      createdAt: Date.now(),
    },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [isAiRecording, setIsAiRecording] = useState(false);
  const [micNotice, setMicNotice] = useState<string>("");
  const [modeBadge, setModeBadge] = useState<"ai" | "offline">("offline");
  const [fallbackHint, setFallbackHint] = useState<string>("");
  const [useElevenLabs, setUseElevenLabs] = useState<boolean>(loadBuddyTtsPreference);
  const [voiceBadge, setVoiceBadge] = useState<"elevenlabs" | "local">("local");
  const [voiceReason, setVoiceReason] = useState<string>("");
  const [voiceNotice, setVoiceNotice] = useState<string>("");
  const [offlineSim, setOfflineSim] = useState<boolean>(isSimulatedOffline);

  const [pinnedVoiceLang, setPinnedVoiceLang] = useState<BuddyVoiceChoice | null>(loadPinnedVoiceLang);
  const voiceChoice: BuddyVoiceChoice = pinnedVoiceLang ?? uiBuddyLang;
  const [aiMicConsent, setAiMicConsent] = useState<boolean>(loadAiMicConsent);
  const [showAiConsentPrompt, setShowAiConsentPrompt] = useState(false);

  const speechRef = useRef<SpeechRecognitionEngine | null>(null);
  const aiRecorderRef = useRef<ActiveAiRecorder | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  if (!speechRef.current) {
    speechRef.current = createBrowserSpeechEngine({
      waitForOutputQuiet: () =>
        voiceOutput ? voiceOutput.waitForQuiet(POST_SPEECH_GUARD_MS) : Promise.resolve(),
      playBeep: () => (voiceOutput ? voiceOutput.playBeep() : Promise.resolve()),
    });
  }

  useEffect(() => {
    return subscribeSimulatedOffline((enabled) => {
      setOfflineSim(enabled);
      if (enabled) {
        setModeBadge("offline");
        setFallbackHint("SIMULATED_OFFLINE");
        setVoiceBadge("local");
        setVoiceReason("OFFLINE_SIMULATED");
      }
    });
  }, []);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    } else {
      void speechRef.current?.cancel();
      aiRecorderRef.current?.cancel();
      aiRecorderRef.current = null;
      setListening(false);
      setIsAiRecording(false);
    }
  }, [open, messages.length]);

  useEffect(() => {
    return () => {
      void speechRef.current?.cancel();
      aiRecorderRef.current?.cancel();
      aiRecorderRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const selectVoiceChoice = useCallback((choice: BuddyVoiceChoice) => {
    setPinnedVoiceLang(choice);
    setMicNotice("");
    try {
      window.localStorage.setItem(BUDDY_VOICE_LANG_KEY, choice);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleElevenLabs = useCallback(() => {
    setUseElevenLabs((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(BUDDY_TTS_MODE_KEY, next ? "elevenlabs" : "local");
      } catch {
        // Ignore storage errors
      }
      if (!next) {
        setVoiceBadge("local");
        setVoiceReason("");
      }
      return next;
    });
  }, []);

  const speakReply = useCallback(
    async (text: string, hintReplyLang?: BuddyLang) => {
      if (!voiceOutput) return;
      // Derive replyLang from actual reply text so Telugu replies ALWAYS pass language_code: "te"
      const resolvedLang = detectMessageLang(text, hintReplyLang ?? uiBuddyLang);
      const result = await voiceOutput.speakBuddyReply(resolvedLang, text, {
        useElevenLabs,
      });
      if (result.provider === "elevenlabs") {
        setVoiceBadge("elevenlabs");
        setVoiceReason("");
        setVoiceNotice("");
      } else {
        setVoiceBadge("local");
        setVoiceReason(result.reason ?? "");
        if (result.reason === "NO_OS_VOICE" && (resolvedLang === "te" || resolvedLang === "hi")) {
          const langLabel = resolvedLang === "te" ? "Telugu" : "Hindi";
          setVoiceNotice(
            `No ${langLabel} OS voice installed — showing text (turn on ElevenLabs or install ${langLabel} voice pack).`,
          );
        } else {
          setVoiceNotice("");
        }
      }
    },
    [uiBuddyLang, useElevenLabs, voiceOutput],
  );

  const sendMessage = useCallback(
    async (rawText: string, explicitLang?: BuddyLang) => {
      const text = rawText.trim();
      if (!text || busy) return;
      // Unlock synchronously on user gesture BEFORE any await!
      voiceOutput?.unlock();
      voiceOutput?.stop();
      setInput("");
      setMicNotice("");

      const scrubbed = scrubBuddyInput(text);
      const displayText = scrubbed.sensitive ? "[Sensitive message blocked locally]" : scrubbed.sanitized;

      const userMsg: BuddyChatMessage = {
        id: `u-${Date.now()}`,
        role: "user",
        text: displayText,
        createdAt: Date.now(),
      };
      const history: BuddyHistoryTurn[] = messages
        .filter((m) => m.id !== "welcome")
        .slice(-6)
        .map((m) => ({
          role: m.role === "user" ? "user" : "model",
          text: m.text,
        }));

      setMessages((prev) => [...prev, userMsg]);
      setBusy(true);

      try {
        const res = await askSlipSaathiBuddy({
          text,
          lang: explicitLang ?? uiBuddyLang,
          currentStep,
          activeForm,
          history,
        });
        if (res.source === "gemini") {
          setModeBadge("ai");
          setFallbackHint("");
        } else if (res.source === "local-buddy") {
          setModeBadge("offline");
          setFallbackHint(res.fallbackReason ?? "");
        }
        const resolvedReplyLang = detectMessageLang(res.reply, res.replyLang ?? explicitLang ?? uiBuddyLang);
        const buddyMsg: BuddyChatMessage = {
          id: `b-${Date.now()}`,
          role: "buddy",
          text: res.reply,
          response: { ...res, replyLang: resolvedReplyLang },
          createdAt: Date.now(),
        };
        setMessages((prev) => [...prev, buddyMsg]);
        void speakReply(res.reply, resolvedReplyLang);
      } finally {
        setBusy(false);
      }
    },
    [activeForm, busy, currentStep, messages, speakReply, uiBuddyLang, voiceOutput],
  );

  const runBrowserListen = useCallback(
    async (targetLang: BuddyLang) => {
      const engine = speechRef.current;
      if (!engine) return;
      if (!engine.isSupported) {
        setMicNotice(langNotSupportedMessage(targetLang));
        return;
      }
      setListening(true);
      setMicNotice("");
      try {
        const result = await engine.listen({
          lang: targetLang,
          expect: "free",
          allowEnglishFallback: false,
          onInterim: (interim) => setInput(interim),
        });
        const rawHeard = result.alternatives[0]?.trim() ?? "";
        setListening(false);
        if (rawHeard) {
          const scrubbed = scrubBuddyInput(rawHeard);
          if (scrubbed.sensitive) {
            recordPrivacySafetyBlock();
            await sendMessage(rawHeard, targetLang);
          } else {
            await sendMessage(scrubbed.sanitized, targetLang);
          }
        }
      } catch (err) {
        setListening(false);
        if (err instanceof SpeechInputFailure) {
          if (err.cancelled) return;
          if (err.code === "language-not-supported") {
            setMicNotice(langNotSupportedMessage(targetLang));
          } else if (err.code === "network") {
            setMicNotice("Internet needed for voice recognition — try typing or turn on Offline Demo.");
          } else if (err.code === "not-allowed") {
            setMicNotice("Microphone permission is blocked. Allow mic access in browser settings.");
          } else if (err.code === "audio-capture") {
            setMicNotice("No microphone found on this device.");
          } else {
            setMicNotice("Could not hear clearly. Please try again or type your question.");
          }
        }
      }
    },
    [sendMessage],
  );

  const runAiTranscribeCapture = useCallback(async () => {
    if (!isMediaRecorderSupported()) {
      setMicNotice("AI Mic recorder unavailable — switching to browser mic.");
      await runBrowserListen(uiBuddyLang);
      return;
    }
    setIsAiRecording(true);
    setListening(true);
    setMicNotice("");

    try {
      const recorder = await startAiAudioRecording(12_000);
      aiRecorderRef.current = recorder;
      const recorded = await recorder.result;
      aiRecorderRef.current = null;
      setIsAiRecording(false);
      setListening(false);

      if (!recorded) return;

      setBusy(true);
      try {
        const res = await fetch("/api/transcribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            audioBase64: recorded.audioBase64,
            mimeType: recorded.mimeType,
            hintLang: uiBuddyLang,
          }),
        });
        if (!res.ok) {
          let code = `UPSTREAM_${res.status}`;
          try {
            const errJson = (await res.json()) as { reason?: unknown };
            if (typeof errJson?.reason === "string") code = errJson.reason;
          } catch {
            // Keep UPSTREAM_<status>
          }
          setMicNotice(`AI Mic unavailable (${code}) — select EN / తెలుగు / हिन्दी pill or type.`);
          return;
        }
        const data = (await res.json()) as {
          transcript?: string;
          detectedLang?: BuddyLang;
        };
        const rawTranscript = (data.transcript ?? "").trim();
        if (!rawTranscript) {
          setMicNotice("Heard silence or unclear audio — please speak closer and try again.");
          return;
        }
        const scrubbed = scrubBuddyInput(rawTranscript);
        const detLang: BuddyLang =
          data.detectedLang === "te" || data.detectedLang === "hi" || data.detectedLang === "en"
            ? data.detectedLang
            : detectMessageLang(scrubbed.sanitized, uiBuddyLang);
        setBusy(false);
        if (scrubbed.sensitive) {
          recordPrivacySafetyBlock();
          await sendMessage(rawTranscript, detLang);
        } else {
          await sendMessage(scrubbed.sanitized, detLang);
        }
      } finally {
        setBusy(false);
      }
    } catch {
      aiRecorderRef.current = null;
      setIsAiRecording(false);
      setListening(false);
      setMicNotice("Microphone capture failed or permission denied.");
    }
  }, [runBrowserListen, sendMessage, uiBuddyLang]);

  const handleMicTap = useCallback(() => {
    // Unlock synchronously at the very start of the tap gesture (before any await!)
    voiceOutput?.unlock();
    voiceOutput?.stop();

    if (aiRecorderRef.current) {
      aiRecorderRef.current.stop();
      return;
    }
    if (listening || speechRef.current?.isActive) {
      void speechRef.current?.cancel();
      setListening(false);
      return;
    }

    if (voiceChoice === "auto") {
      if (offlineSim) {
        setMicNotice("Village Offline Mode active — using browser mic.");
        void runBrowserListen(uiBuddyLang);
        return;
      }
      if (!aiMicConsent) {
        setShowAiConsentPrompt(true);
        return;
      }
      void runAiTranscribeCapture();
      return;
    }

    void runBrowserListen(voiceChoice);
  }, [aiMicConsent, listening, offlineSim, runAiTranscribeCapture, runBrowserListen, uiBuddyLang, voiceChoice, voiceOutput]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[75] flex justify-end bg-slate-950/45 backdrop-blur-xs print:hidden">
      <aside
        aria-label="Ask Slip Saathi Buddy"
        className="flex h-full w-full max-w-md flex-col border-l-4 border-[#0A3678] bg-[#FBF8F1] shadow-2xl"
      >
        <header className="space-y-2 border-b border-[#DCE4EE] bg-white px-4 py-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="text-[19px] font-black text-[#0A3678]">Ask Buddy</h2>
                <span
                  title={
                    modeBadge === "ai"
                      ? "Connected to Gemini AI Buddy"
                      : fallbackHint
                        ? `Offline local mode (${fallbackHint})`
                        : "Offline local mode"
                  }
                  className={`rounded-full px-2 py-0.5 text-[11px] font-black ${
                    modeBadge === "ai"
                      ? "bg-[#DCFCE7] text-[#15803D]"
                      : "bg-[#EBF2FD] text-[#0A3678]"
                  }`}
                >
                  {modeBadge === "ai"
                    ? "Buddy: AI Online"
                    : offlineSim || fallbackHint === "SIMULATED_OFFLINE"
                      ? "Buddy: Offline Local (Simulated)"
                      : "Buddy: Offline Local"}
                </span>
                <span
                  title={
                    voiceBadge === "elevenlabs"
                      ? "Speaking via ElevenLabs dynamic TTS"
                      : voiceReason
                        ? `Local voice fallback (${voiceReason})`
                        : "Using local browser voice"
                  }
                  className={`rounded-full px-2 py-0.5 text-[11px] font-black ${
                    voiceBadge === "elevenlabs"
                      ? "bg-[#FEF3C7] text-[#92400E]"
                      : "bg-[#F1F5F9] text-[#475569]"
                  }`}
                >
                  {voiceBadge === "elevenlabs" ? "Voice: ElevenLabs" : "Voice: Local"}
                </span>
              </div>
              <p className="mt-0.5 text-[12px] font-semibold text-[#475569]">
                Slip Saathi &bull; Ask mid-form safely without losing entered fields
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                voiceOutput?.stop();
                aiRecorderRef.current?.cancel();
                onClose();
              }}
              aria-label="Close Ask Buddy"
              className="kiosk-focus rounded-[12px] border border-[#CBD5E1] bg-white p-2 text-[#111827]"
            >
              <Icon name="close" size={20} />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#DCE4EE] bg-[#F8FAFC] px-3 py-1.5 text-[12px]">
            <label className="flex cursor-pointer items-center gap-2 font-bold text-[#0F172A]">
              <input
                type="checkbox"
                checked={useElevenLabs}
                onChange={toggleElevenLabs}
                className="h-4 w-4 accent-[#0A3678]"
              />
              <span>Voice: {useElevenLabs ? "ElevenLabs AI" : "Local"}</span>
            </label>
            <label className="flex cursor-pointer items-center gap-1.5 font-bold text-[#92400E]">
              <input
                type="checkbox"
                checked={offlineSim}
                onChange={(e) => setSimulatedOffline(e.target.checked)}
                className="h-4 w-4 accent-[#D97706]"
              />
              <span>Village Offline</span>
            </label>
            <span className="font-semibold text-[#64748B]">Powered by ElevenLabs</span>
          </div>
        </header>

        <div className="flex-1 space-y-3 overflow-y-auto p-4 text-[15px]">
          {voiceNotice && (
            <div
              role="status"
              className="rounded-[12px] border border-[#F59E0B] bg-[#FEF3C7] px-3 py-2 text-[12px] font-bold text-[#92400E]"
            >
              {voiceNotice}
            </div>
          )}

          {showAiConsentPrompt && (
            <div
              role="dialog"
              aria-label="Auto AI Mic Consent"
              className="space-y-2 rounded-[14px] border-2 border-[#0A3678] bg-white p-3.5 text-[13px] shadow-sm"
            >
              <p className="font-black text-[#0A3678]">Allow Auto (AI Mic) Transcription?</p>
              <p className="text-[#334155]">
                Auto mode records up to 12 seconds of speech and sends it securely to{" "}
                <code className="font-mono">/api/transcribe</code> to detect Telugu, Hindi, or English. Audio is never stored.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAiMicConsent(true);
                    setShowAiConsentPrompt(false);
                    try {
                      window.localStorage.setItem(AI_MIC_CONSENT_KEY, "1");
                    } catch {
                      // Ignore
                    }
                    voiceOutput?.unlock();
                    void runAiTranscribeCapture();
                  }}
                  className="rounded-[10px] bg-[#0A3678] px-3 py-1.5 text-[12px] font-bold text-white"
                >
                  Allow &amp; Record
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAiConsentPrompt(false);
                    selectVoiceChoice(uiBuddyLang);
                  }}
                  className="rounded-[10px] border border-[#CBD5E1] px-3 py-1.5 text-[12px] font-bold text-[#334155]"
                >
                  Use Browser Mic
                </button>
              </div>
            </div>
          )}

          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
            >
              <div
                className={`max-w-[90%] rounded-[18px] px-4 py-2.5 leading-snug shadow-xs ${
                  m.role === "user"
                    ? "bg-[#0A3678] font-semibold text-white"
                    : m.response?.safetyAlert
                      ? "border-2 border-[#B91C1C] bg-[#FEF2F2] font-bold text-[#991B1B]"
                      : "border border-[#DCE4EE] bg-white font-medium text-[#0F172A]"
                }`}
              >
                <p>{m.text}</p>
                {m.response?.extracted?.amount && (
                  <p className="mt-1.5 text-[12px] font-bold text-[#0A3678]">
                    Detected amount: ₹{m.response.extracted.amount.toLocaleString("en-IN")}
                    {m.response.extracted.tenure ? ` • ${m.response.extracted.tenure}` : ""}
                  </p>
                )}
                {m.role === "buddy" && m.id !== "welcome" && (
                  <button
                    type="button"
                    onClick={() => {
                      voiceOutput?.unlock();
                      void speakReply(m.text, m.response?.replyLang);
                    }}
                    className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-bold text-[#0A3678] hover:bg-[#EBF2FD]"
                  >
                    <Icon name="speaker" size={12} />
                    <span>Replay</span>
                  </button>
                )}
              </div>

              {m.response?.suggestedFormCode && (
                <button
                  type="button"
                  onClick={() => {
                    onApplySuggestion(m.response!);
                    onClose();
                  }}
                  className={`kiosk-focus mt-2 max-w-full whitespace-normal break-words rounded-[12px] border-2 px-3.5 py-2 text-left text-[13px] font-bold leading-snug ${
                    m.response.requiresPermission
                      ? "border-[#D97706] bg-[#FEF3C7] text-[#92400E]"
                      : "border-[#15803D] bg-[#F0FDF4] text-[#15803D]"
                  }`}
                >
                  {m.response.actionLabel ??
                    FORM_ACTION_LABELS[m.response.suggestedFormCode] ??
                    m.response.suggestedFormCode}{" "}
                  →
                </button>
              )}
            </div>
          ))}
          {busy && <p className="text-[13px] font-bold text-[#475569]">Buddy is thinking…</p>}
          <div ref={endRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            voiceOutput?.unlock();
            void sendMessage(input);
          }}
          className="space-y-2 border-t border-[#DCE4EE] bg-white p-3"
        >
          <p className="text-[11px] font-semibold text-[#64748B]">
            Local Demo Mode — never type or speak your ATM PIN, OTP, CVV, or password.
          </p>

          {/* 1-tap Spoken Language Pill Row */}
          <div
            role="group"
            aria-label="Spoken microphone language"
            className="flex flex-wrap items-center gap-1.5"
          >
            <span className="text-[11px] font-black text-[#475569]">Mic:</span>
            {VOICE_PILLS.map((pill) => {
              const active = voiceChoice === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => selectVoiceChoice(pill.id)}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-black transition-colors ${
                    active
                      ? "border-[#0A3678] bg-[#0A3678] text-white"
                      : "border-[#CBD5E1] bg-[#F8FAFC] text-[#334155] hover:bg-[#EBF2FD]"
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          {listening && (
            <p
              role="status"
              aria-live="polite"
              className="rounded-[10px] border border-[#15803D] bg-[#F0FDF4] px-2.5 py-1 text-[12px] font-bold text-[#15803D]"
            >
              {listeningStatusLabel(voiceChoice, isAiRecording)}
            </p>
          )}

          {micNotice && (
            <p
              role="alert"
              className="rounded-[10px] border border-[#D97706] bg-[#FEF3C7] px-2.5 py-1 text-[12px] font-bold text-[#92400E]"
            >
              {micNotice}
            </p>
          )}

          <div className="flex flex-wrap gap-1.5">
            {["Deposit 5000", "Withdraw 80000", "ఫిక్స్‌డ్ డిపాజిట్ అంటే ఏమిటి?", "PAN rule?"].map(
              (chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => {
                    voiceOutput?.unlock();
                    void sendMessage(chip);
                  }}
                  className="rounded-full border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1 text-[12px] font-bold text-[#0A3678] hover:bg-[#EBF2FD]"
                >
                  {chip}
                </button>
              ),
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleMicTap}
              aria-label={listening ? "Stop listening" : "Speak to Buddy"}
              className={`kiosk-focus flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 ${
                listening
                  ? "border-[#F59E0B] bg-[#15803D] text-white"
                  : "border-[#0A3678] bg-[#EBF2FD] text-[#0A3678]"
              }`}
            >
              <Icon name="mic" size={22} />
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={600}
              placeholder={
                listening ? listeningStatusLabel(voiceChoice, isAiRecording) : "Ask Buddy (EN / తెలుగు / हिन्दी)…"
              }
              className="kiosk-focus min-h-12 flex-1 rounded-[12px] border-2 border-[#CBD5E1] px-3 text-[15px] font-medium"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              className="kiosk-focus-on-primary min-h-12 rounded-[12px] bg-[#0A3678] px-4 font-bold text-white disabled:opacity-50"
            >
              Send
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}
