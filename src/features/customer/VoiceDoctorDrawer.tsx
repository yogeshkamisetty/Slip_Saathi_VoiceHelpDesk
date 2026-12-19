import { useCallback, useEffect, useState } from "react";
import { Icon } from "../../components/Icon";
import {
  listAvailableVoiceLanguages,
  type VoiceOutputController,
} from "../../speech/output";
import { queryMicrophonePermission } from "../../speech/input";
import { defaultBrowserSpeechProvider } from "../../speech/provider";
import type { Lang } from "../../types";

export interface VoiceDoctorDrawerProps {
  open: boolean;
  lang: Lang;
  voiceOutput: VoiceOutputController | null;
  onClose: () => void;
}

interface DiagnosticState {
  secureContext: boolean;
  speechRecognitionSupported: boolean;
  onDeviceHint: boolean;
  micPermission: string;
  online: boolean;
  voices: Record<Lang, string | null> | null;
  mp3TestResult: Partial<Record<Lang, "ok" | "fail" | "testing">>;
  liveCaptureStatus: "idle" | "testing" | "ok" | "fail";
  liveCaptureNote?: string;
}

export function VoiceDoctorDrawer({
  open,
  lang,
  voiceOutput,
  onClose,
}: VoiceDoctorDrawerProps) {
  const [diag, setDiag] = useState<DiagnosticState>({
    secureContext: false,
    speechRecognitionSupported: false,
    onDeviceHint: false,
    micPermission: "unknown",
    online: true,
    voices: null,
    mp3TestResult: {},
    liveCaptureStatus: "idle",
  });

  const runChecks = useCallback(async () => {
    const secureContext = typeof window !== "undefined" ? Boolean(window.isSecureContext) : false;
    const speechRecognitionSupported = defaultBrowserSpeechProvider.isAvailable();
    const onDeviceHint = defaultBrowserSpeechProvider.isOnDeviceSupported();
    const online = typeof navigator !== "undefined" ? navigator.onLine : true;
    const [micPermission, voices] = await Promise.all([
      queryMicrophonePermission(),
      listAvailableVoiceLanguages(),
    ]);
    setDiag((prev) => ({
      ...prev,
      secureContext,
      speechRecognitionSupported,
      onDeviceHint,
      micPermission,
      online,
      voices,
    }));
  }, []);

  useEffect(() => {
    if (open) {
      void runChecks();
    }
  }, [open, runChecks]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const testMp3Clip = async (targetLang: Lang) => {
    voiceOutput?.unlock();
    setDiag((prev) => ({
      ...prev,
      mp3TestResult: { ...prev.mp3TestResult, [targetLang]: "testing" },
    }));
    const ok = (await voiceOutput?.playClipTest(targetLang)) ?? false;
    setDiag((prev) => ({
      ...prev,
      mp3TestResult: { ...prev.mp3TestResult, [targetLang]: ok ? "ok" : "fail" },
    }));
  };

  const testLiveMic = async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setDiag((prev) => ({
        ...prev,
        liveCaptureStatus: "fail",
        liveCaptureNote: "getUserMedia unavailable on this browser or non-HTTPS origin.",
      }));
      return;
    }
    setDiag((prev) => ({ ...prev, liveCaptureStatus: "testing", liveCaptureNote: undefined }));
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const trackLabel = stream.getAudioTracks()[0]?.label || "Microphone active";
      stream.getTracks().forEach((tr) => tr.stop());
      setDiag((prev) => ({
        ...prev,
        micPermission: "granted",
        liveCaptureStatus: "ok",
        liveCaptureNote: `Live capture OK (${trackLabel})`,
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Microphone capture denied.";
      setDiag((prev) => ({
        ...prev,
        liveCaptureStatus: "fail",
        liveCaptureNote: msg,
      }));
    }
  };

  if (!open) return null;

  const badge = (ok: boolean, okLabel: string, failLabel: string) => (
    <span
      className={`rounded-full px-2.5 py-0.5 text-[12px] font-black ${
        ok ? "bg-[#DCFCE7] text-[#15803D]" : "bg-[#FEE2E2] text-[#B91C1C]"
      }`}
    >
      {ok ? okLabel : failLabel}
    </span>
  );

  return (
    <div className="fixed inset-0 z-[70] flex justify-end bg-slate-950/50 backdrop-blur-xs">
      <aside
        aria-label="Voice Check / Mic Doctor"
        className="flex h-full w-full max-w-md flex-col border-l-4 border-[#0A3678] bg-[#FBF8F1] p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#DCE4EE] pb-3.5">
          <div>
            <h2 className="text-[20px] font-black text-[#0A3678]">Voice Check / Mic Doctor</h2>
            <p className="text-[13px] font-semibold text-[#475569]">
              1-click browser speech, microphone &amp; offline MP3 diagnostics
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Voice Check"
            className="kiosk-focus rounded-[12px] border border-[#CBD5E1] bg-white p-2 text-[#111827] hover:border-[#0A3678]"
          >
            <Icon name="close" size={20} />
          </button>
        </div>

        <div className="mt-4 flex-1 space-y-3 overflow-y-auto pr-1 text-[14px]">
          <div className="kiosk-card space-y-2.5 p-4">
            <div className="flex items-center justify-between">
              <span className="font-bold">1. Secure context (HTTPS / localhost)</span>
              {badge(diag.secureContext, "OK", "BLOCKED")}
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold">2. Browser SpeechRecognition</span>
              {badge(diag.speechRecognitionSupported, "SUPPORTED", "MISSING")}
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold">3. On-device STT flag (processLocally)</span>
              <span className="rounded-full bg-[#EBF2FD] px-2.5 py-0.5 text-[12px] font-bold text-[#0A3678]">
                {diag.onDeviceHint ? "HINT AVAILABLE" : "STANDARD"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold">4. Microphone permission</span>
              <span className="rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[12px] font-black uppercase text-[#92400E]">
                {diag.micPermission}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold">5. Network (for Chrome cloud STT)</span>
              {badge(diag.online, "ONLINE", "OFFLINE")}
            </div>
            {!diag.online && (
              <p className="rounded-[10px] border border-[#F59E0B] bg-[#FEF3C7] p-2.5 text-[13px] font-semibold text-[#92400E]">
                Offline: Pre-baked MP3 voice prompts, buttons, keypad &amp; PDF slips work 100% offline. Browser speech-to-text needs internet in most Chrome builds.
              </p>
            )}
          </div>

          <div className="kiosk-card space-y-2.5 p-4">
            <p className="font-black text-[#0A3678]">Live Microphone Capture Test</p>
            <button
              type="button"
              onClick={() => void testLiveMic()}
              className="kiosk-focus-on-primary min-h-11 w-full rounded-[12px] bg-[#0A3678] px-4 py-2 text-[14px] font-bold text-white hover:bg-[#08295C]"
            >
              {diag.liveCaptureStatus === "testing" ? "Testing mic…" : "Run Live Mic Test"}
            </button>
            {diag.liveCaptureNote && (
              <p
                className={`text-[13px] font-bold ${
                  diag.liveCaptureStatus === "ok" ? "text-[#15803D]" : "text-[#B91C1C]"
                }`}
              >
                {diag.liveCaptureNote}
              </p>
            )}
          </div>

          <div className="kiosk-card space-y-2.5 p-4">
            <p className="font-black text-[#0A3678]">Local MP3 Audio Pack Test (Offline)</p>
            <div className="grid grid-cols-3 gap-2">
              {(["en", "hi", "te"] as const).map((l) => {
                const st = diag.mp3TestResult[l];
                return (
                  <button
                    key={l}
                    type="button"
                    onClick={() => void testMp3Clip(l)}
                    className={`kiosk-focus min-h-11 rounded-[12px] border-2 px-2 py-1.5 text-[13px] font-bold ${
                      st === "ok"
                        ? "border-[#15803D] bg-[#F0FDF4] text-[#15803D]"
                        : st === "fail"
                          ? "border-[#B91C1C] bg-[#FEF2F2] text-[#B91C1C]"
                          : l === lang
                            ? "border-[#0A3678] bg-[#EBF2FD] text-[#0A3678]"
                            : "border-[#CBD5E1] bg-white text-[#334155]"
                    }`}
                  >
                    {l.toUpperCase()} {st === "ok" ? "✓" : st === "fail" ? "✕" : st === "testing" ? "…" : "▶"}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="kiosk-card space-y-2 p-4">
            <p className="font-black text-[#0A3678]">OS Text-to-Speech Voices</p>
            {diag.voices ? (
              <ul className="space-y-1.5 text-[13px]">
                {(["en", "hi", "te"] as const).map((l) => (
                  <li key={l} className="flex items-center justify-between gap-2">
                    <span className="font-bold uppercase">{l}-IN</span>
                    <span className="truncate font-semibold text-[#475569]">
                      {diag.voices?.[l] || "Missing (uses MP3 + digit clips)"}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-[#64748B]">Checking installed voices…</p>
            )}
          </div>
        </div>

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => void runChecks()}
            className="kiosk-focus flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-[12px] border-2 border-[#0A3678] bg-white font-bold text-[#0A3678] hover:bg-[#EBF2FD]"
          >
            <Icon name="refresh" size={16} />
            <span>Re-check</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="kiosk-focus-on-primary min-h-11 flex-1 rounded-[12px] bg-[#0A3678] font-bold text-white"
          >
            Done
          </button>
        </div>
      </aside>
    </div>
  );
}
