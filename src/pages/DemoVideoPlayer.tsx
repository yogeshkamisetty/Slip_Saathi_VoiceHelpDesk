import { useEffect, useRef, useState } from "react";
import { BrandLogo } from "../components/BrandLogo";
import { Icon } from "../components/Icon";
import { getOrCreateSharedAudioContext } from "../speech/output";

type VideoNarrationLang = "en" | "hi" | "te";

interface VideoSceneSpec {
  id: number;
  title: string;
  startSec: number;
  endSec: number;
  captions: Record<VideoNarrationLang, string>;
}

const TOTAL_DURATION_SEC = 85;

const SCENES: readonly VideoSceneSpec[] = [
  {
    id: 1,
    title: "1. Hook",
    startSec: 0,
    endSec: 8,
    captions: {
      en: "Waiting in bank queues to fill slips is frustrating. What if you could just talk?",
      hi: "बैंक में पर्ची भरने की लंबी कतार परेशान करती है। अगर आप सिर्फ़ बोलकर काम कर सकें तो?",
      te: "బ్యాంకు స్లిప్ నింపడానికి క్యూలో నిలబడటం కష్టంగా ఉందా? కేవలం మాట్లాడితే చాలు!",
    },
  },
  {
    id: 2,
    title: "2. Introduce Slip Saathi",
    startSec: 8,
    endSec: 18,
    captions: {
      en: "Meet Slip Saathi — your calm, voice-powered bank help desk for everyone.",
      hi: "मिलिए स्लिप साथी से — आपकी आवाज़ से चलने वाला भरोसेमंद बैंक सहायता डेस्क।",
      te: "ఇది స్లిప్ సాథీ — మీ మాటతో పనిచేసే సులభమైన బ్యాంక్ సహాయ డెస్క్.",
    },
  },
  {
    id: 3,
    title: "3. Live Voice Interaction",
    startSec: 18,
    endSec: 40,
    captions: {
      en: "Tap the big microphone and speak naturally: “Deposit two thousand five hundred rupees.” Instant spoken and on-screen confirmation!",
      hi: "बड़ा माइक दबाएँ और सहज बोलें: “ढाई हज़ार रुपये जमा करने हैं।” तुरंत स्क्रीन और आवाज़ में जवाब पाएँ!",
      te: "పెద్ద మైక్ నొక్కి “రెండున్నర వేలు డిపాజిట్ చేయాలి” అని చెప్పండి. వెంటనే స్పష్టమైన సమాధానం!",
    },
  },
  {
    id: 4,
    title: "4. Key Features",
    startSec: 40,
    endSec: 65,
    captions: {
      en: "Speak in हिन्दी, తెలుగు, தமிழ் or English • Passbook photo reader • Instant staff counter escalation • Step-by-step read-back.",
      hi: "अपनी भाषा में बोलें • पासबुक फोटो पहचान • एक बटन पर कर्मचारी सहायता • हर कदम की स्पष्ट पुष्टि।",
      te: "మీ సొంత భాషలో మాట్లాడండి • పాస్‌బుక్ ఫోటో రీడర్ • తక్షణ సిబ్బంది సహాయం • ప్రతి దశలో నిర్ధారణ.",
    },
  },
  {
    id: 5,
    title: "5. Result & Benefit",
    startSec: 65,
    endSec: 75,
    captions: {
      en: "Your A5 slip prints with token A-007 and customer data clears automatically. Problems solved in seconds, not hours.",
      hi: "टोकन A-007 के साथ A5 पर्ची तैयार और गोपनीय डेटा स्वतः साफ़। घंटों का काम कुछ सेकंड में!",
      te: "టోకెన్ A-007 తో A5 స్లిప్ ప్రింట్ అవుతుంది. నిమిషాల పని సెకన్లలో పూర్తవుతుంది!",
    },
  },
  {
    id: 6,
    title: "6. Call to Action",
    startSec: 75,
    endSec: 85,
    captions: {
      en: "Try Slip Saathi today — dignified, accessible banking for every citizen.",
      hi: "आज ही स्लिप साथी आज़माएँ — हर नागरिक के लिए सरल और सम्मानजनक बैंकिंग।",
      te: "ఈరోజే స్లిప్ సాథీని ప్రయత్నించండి — ప్రతి ఒక్కరికీ సులభమైన బ్యాంకింగ్.",
    },
  },
];

function formatClock(sec: number): string {
  const whole = Math.max(0, Math.min(TOTAL_DURATION_SEC, Math.floor(sec)));
  const m = Math.floor(whole / 60);
  const s = String(whole % 60).padStart(2, "0");
  return `${m}:${s}`;
}

export function DemoVideoPlayer({ onExit }: { onExit?: () => void }) {
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [narrationLang, setNarrationLang] = useState<VideoNarrationLang>("en");
  const [soundEnabled, setSoundEnabled] = useState(true);
  const lastSpokenSceneRef = useRef<number | null>(null);

  const currentScene =
    SCENES.find((sc) => elapsed >= sc.startSec && elapsed < sc.endSec) ?? SCENES[SCENES.length - 1];

  useEffect(() => {
    if (!playing) return undefined;
    const id = window.setInterval(() => {
      setElapsed((prev) => Math.min(TOTAL_DURATION_SEC, Number((prev + 0.2).toFixed(1))));
    }, 200);
    return () => window.clearInterval(id);
  }, [playing]);

  useEffect(() => {
    if (playing && elapsed >= TOTAL_DURATION_SEC) {
      setPlaying(false);
    }
  }, [elapsed, playing]);

  // Speak narration + subtle warm chord at each scene boundary when playing with sound
  useEffect(() => {
    if (!playing || !soundEnabled) return;
    if (lastSpokenSceneRef.current === currentScene.id) return;
    lastSpokenSceneRef.current = currentScene.id;

    const ctx = getOrCreateSharedAudioContext();
    if (ctx) {
      try {
        const now = ctx.currentTime;
        [261.63, 329.63, 392.0].forEach((freq) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(freq, now);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.exponentialRampToValueAtTime(0.025, now + 0.15);
          gain.gain.exponentialRampToValueAtTime(0.0008, now + 1.8);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 1.85);
        });
      } catch {
        // Ignore Web Audio policy errors
      }
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(currentScene.captions[narrationLang]);
        u.lang = narrationLang === "hi" ? "hi-IN" : narrationLang === "te" ? "te-IN" : "en-IN";
        u.rate = 0.95;
        window.speechSynthesis.speak(u);
      } catch {
        // Ignore speech synthesis errors
      }
    }
  }, [currentScene, narrationLang, playing, soundEnabled]);

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const featureSubIndex =
    currentScene.id === 4 ? Math.min(3, Math.floor((elapsed - 40) / 6.25)) : 0;

  const featureCards = [
    {
      badge: "Feature 1 • Multilingual",
      heading: "Speak in your own language",
      detail:
        "हिन्दी, తెలుగు, தமிழ் & English — understands fractions like “ढाई हज़ार” and “రెండున్నర వేలు”.",
      icon: "language" as const,
    },
    {
      badge: "Feature 2 • 24/7 Instant Guidance",
      heading: "Instant answers & passbook camera",
      detail: "Reads passbooks, counts ₹500–₹10 notes automatically, and blocks PIN/OTP leaks.",
      icon: "passbook" as const,
    },
    {
      badge: "Feature 3 • Human Escalation",
      heading: "One-tap ticket to bank staff",
      detail: "Issues token A-007 straight to the live /staff desk with audio alert.",
      icon: "staff" as const,
    },
    {
      badge: "Feature 4 • Verified Summary",
      heading: "Spoken step-by-step confirmation",
      detail: "Reads back every digit group, redoes single fields on request, and auto-clears PII.",
      icon: "summary" as const,
    },
  ];

  return (
    <main className="min-h-screen bg-[#111827] px-4 py-6 text-white md:px-8">
      <div className="mx-auto max-w-[1280px] space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <BrandLogo size={30} tone="light" className="shrink-0" />
            <p className="text-[20px] font-bold text-white">
              Slip Saathi — Product Demo Video (16:9 • 1:25)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {(["en", "hi", "te"] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => {
                  lastSpokenSceneRef.current = null;
                  setNarrationLang(l);
                }}
                className={`kiosk-focus-on-primary min-h-16 rounded-[20px] border-2 px-4 py-2 text-[20px] font-bold ${
                  narrationLang === l
                    ? "border-[#F59E0B] bg-[#0B3D91] text-white"
                    : "border-white bg-[#111827] text-white"
                }`}
              >
                {l === "en" ? "English" : l === "hi" ? "हिन्दी" : "తెలుగు"}
              </button>
            ))}
            {onExit && (
              <button
                type="button"
                onClick={() => {
                  setPlaying(false);
                  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
                  onExit();
                }}
                className="kiosk-focus-on-primary min-h-16 rounded-[20px] border-2 border-white bg-white px-5 py-2 text-[20px] font-bold text-[#111827]"
              >
                Open Live App
              </button>
            )}
          </div>
        </header>

        {/* 16:9 1080p Stage */}
        <div className="relative aspect-video w-full overflow-hidden rounded-[20px] border-4 border-[#E5E7EB] bg-[#FFFBF5] text-[#111827] shadow-2xl">
          <div className="flex h-12 items-center justify-between bg-[#B91C1C] px-6 text-[20px] font-bold text-white">
            <span className="flex items-center gap-2">
              <Icon name="warning" size={22} />
              <span>Never tell anyone your PIN or OTP</span>
            </span>
            <span>{currentScene.title}</span>
          </div>

          <div className="flex h-[calc(100%-136px)] flex-col items-center justify-center px-8 py-6 text-center">
            {currentScene.id === 1 && (
              <div className="max-w-4xl space-y-6">
                <span className="inline-block rounded-[20px] border-2 border-[#0B3D91] bg-white px-5 py-2 text-[22px] font-bold text-[#0B3D91]">
                  Slip Saathi • Voice Help Desk
                </span>
                <h1 className="text-[40px] font-black leading-tight text-[#111827] md:text-[56px]">
                  Stuck filling a bank slip? Just ask Saathi.
                </h1>
              </div>
            )}

            {currentScene.id === 2 && (
              <div className="flex flex-col items-center space-y-5">
                <div className="flex h-20 w-20 items-center justify-center rounded-[20px] border-2 border-[#0A3678] bg-white shadow-xs">
                  <BrandLogo size={48} />
                </div>
                <h2 className="text-[38px] font-black text-[#0A3678] md:text-[50px]">
                  Slip Saathi
                </h2>
                <div className="flex h-[136px] w-[136px] items-center justify-center rounded-full border-[6px] border-[#0B3D91] bg-[#0B3D91] text-white">
                  <Icon name="mic" size={58} />
                </div>
              </div>
            )}

            {currentScene.id === 3 && (
              <div className="grid w-full max-w-5xl items-center gap-6 md:grid-cols-2">
                <div className="flex flex-col items-center">
                  <div className="mic-listening relative flex h-[144px] w-[144px] items-center justify-center rounded-full border-[6px] border-[#F59E0B] bg-[#0B3D91] text-white">
                    <Icon name="mic" size={60} />
                  </div>
                  <p className="mt-5 rounded-[20px] border-2 border-[#F59E0B] bg-white px-5 py-3 text-[22px] font-bold">
                    {elapsed < 27 ? "“मुझे ढाई हज़ार रुपये जमा करने हैं…”" : "“ढाई हज़ार रुपये (₹2,500)”"}
                  </p>
                </div>
                <div className="rounded-[20px] border-2 border-[#15803D] bg-white p-6 text-left">
                  <p className="text-[20px] font-bold text-[#15803D]">
                    Parsed &amp; spoken reply in 0.3 s
                  </p>
                  <p className="mt-2 text-[44px] font-black text-[#0B3D91]">₹2,500</p>
                  <p className="mt-1 text-[22px] font-semibold text-[#4B5563]">
                    Rupees Two Thousand Five Hundred Only
                  </p>
                </div>
              </div>
            )}

            {currentScene.id === 4 && (
              <div className="w-full max-w-3xl rounded-[20px] border-4 border-[#0B3D91] bg-white p-8 text-left transition-all">
                <div className="flex items-center gap-4">
                  <span className="flex h-16 w-16 items-center justify-center rounded-[16px] bg-[#0B3D91] text-white">
                    <Icon name={featureCards[featureSubIndex].icon} size={36} />
                  </span>
                  <span className="text-[20px] font-bold text-[#0B3D91]">
                    {featureCards[featureSubIndex].badge}
                  </span>
                </div>
                <h2 className="mt-4 text-[36px] font-black leading-tight text-[#111827] md:text-[44px]">
                  {featureCards[featureSubIndex].heading}
                </h2>
                <p className="mt-3 text-[24px] font-semibold leading-relaxed text-[#4B5563]">
                  {featureCards[featureSubIndex].detail}
                </p>
              </div>
            )}

            {currentScene.id === 5 && (
              <div className="flex flex-col items-center space-y-4">
                <div className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#15803D] bg-[#F0FDF4] text-[#15803D]">
                  <Icon name="done" size={40} />
                </div>
                <p className="text-[22px] font-bold text-[#4B5563]">
                  Slip Printed &amp; Counter Token Issued
                </p>
                <div className="rounded-[20px] border-4 border-[#0B3D91] bg-white px-10 py-4 text-[64px] font-black leading-none text-[#0B3D91]">
                  A-007
                </div>
              </div>
            )}

            {currentScene.id === 6 && (
              <div className="flex flex-col items-center space-y-5">
                <BrandLogo size={56} />
                <h2 className="text-[42px] font-black text-[#0A3678] md:text-[56px]">
                  Try Slip Saathi Today
                </h2>
                <p className="text-[24px] font-bold text-[#111827]">
                  Voice-First Banking Help Desk • हिन्दी • తెలుగు • தமிழ் • English
                </p>
              </div>
            )}
          </div>

          {/* On-screen caption bar */}
          <div className="absolute inset-x-0 bottom-0 flex min-h-[88px] items-center justify-center bg-[#111827] px-6 py-4 text-center">
            <p className="max-w-5xl text-[22px] font-bold leading-snug text-white md:text-[24px]">
              {currentScene.captions[narrationLang]}
            </p>
          </div>
        </div>

        {/* Playback transport controls */}
        <div className="flex flex-wrap items-center gap-4 rounded-[20px] border-2 border-[#4B5563] bg-[#1F2937] p-4">
          <button
            type="button"
            onClick={() => {
              if (elapsed >= TOTAL_DURATION_SEC) {
                setElapsed(0);
                lastSpokenSceneRef.current = null;
              }
              setPlaying((p) => !p);
            }}
            className="kiosk-focus-on-primary min-h-16 min-w-[140px] rounded-[20px] border-2 border-[#F59E0B] bg-[#0B3D91] px-6 py-3 text-[20px] font-bold text-white"
          >
            {playing ? "Pause" : elapsed >= TOTAL_DURATION_SEC ? "Replay" : "Play"}
          </button>

          <button
            type="button"
            onClick={() => {
              setElapsed(0);
              lastSpokenSceneRef.current = null;
              setPlaying(true);
            }}
            className="kiosk-focus-on-primary min-h-16 rounded-[20px] border-2 border-white bg-transparent px-5 py-3 text-[20px] font-bold text-white"
          >
            Restart
          </button>

          <input
            type="range"
            min={0}
            max={TOTAL_DURATION_SEC}
            step={0.5}
            value={elapsed}
            aria-label="Video timeline"
            onChange={(e) => {
              lastSpokenSceneRef.current = null;
              setElapsed(Number(e.target.value));
            }}
            className="h-6 min-w-[200px] flex-1 accent-[#F59E0B]"
          />

          <span className="text-[20px] font-bold">
            {formatClock(elapsed)} / {formatClock(TOTAL_DURATION_SEC)}
          </span>

          <button
            type="button"
            onClick={() => {
              setSoundEnabled((s) => {
                if (s && "speechSynthesis" in window) {
                  window.speechSynthesis.cancel();
                }
                return !s;
              });
            }}
            className="kiosk-focus-on-primary min-h-16 rounded-[20px] border-2 border-white bg-transparent px-5 py-3 text-[20px] font-bold text-white"
          >
            {soundEnabled ? "Sound: ON" : "Sound: OFF"}
          </button>
        </div>
      </div>
    </main>
  );
}
