import { useEffect, useMemo, useRef, useState } from "react";
import { BrandLogo } from "../components/BrandLogo";
import { Icon } from "../components/Icon";
import { MicButton } from "../components/MicButton";
import { createTranslator } from "../i18n";
import {
  isSensitive,
  parseAmount,
  parseCommand,
  parseDigits,
  parseNotes,
  parsePurpose,
  parseYesNo,
} from "../logic/parser";
import {
  createBrowserSpeechEngine,
  SpeechInputFailure,
  type ListenExpectType,
  type SpeechRecognitionEngine,
} from "../speech/input";
import type { Lang, MicState } from "../types";
import { PromptInspectorPanel } from "./PromptInspectorPanel";

export type LabPhraseType = "digits" | "amount" | "yesno" | "purpose" | "notes";

export interface LabTargetPhrase {
  id: string;
  lang: Lang;
  type: LabPhraseType;
  parserFn: "parseDigits" | "parseAmount" | "parseYesNo" | "parsePurpose" | "parseNotes";
  phrase: string;
  expected: unknown;
}

export const LAB_TARGET_PHRASES: readonly LabTargetPhrase[] = [
  // Hindi (hi)
  {
    id: "hi-1",
    lang: "hi",
    type: "digits",
    parserFn: "parseDigits",
    phrase: "पाँच चार दो एक",
    expected: "5421",
  },
  {
    id: "hi-2",
    lang: "hi",
    type: "digits",
    parserFn: "parseDigits",
    phrase: "five four two one",
    expected: "5421",
  },
  {
    id: "hi-3",
    lang: "hi",
    type: "amount",
    parserFn: "parseAmount",
    phrase: "ढाई हज़ार",
    expected: 2500,
  },
  {
    id: "hi-4",
    lang: "hi",
    type: "amount",
    parserFn: "parseAmount",
    phrase: "बारह हज़ार पाँच सौ",
    expected: 12500,
  },
  {
    id: "hi-5",
    lang: "hi",
    type: "amount",
    parserFn: "parseAmount",
    phrase: "डेढ़ लाख",
    expected: 150000,
  },
  {
    id: "hi-6",
    lang: "hi",
    type: "yesno",
    parserFn: "parseYesNo",
    phrase: "हाँ जी",
    expected: "yes",
  },
  { id: "hi-7", lang: "hi", type: "yesno", parserFn: "parseYesNo", phrase: "नहीं", expected: "no" },
  {
    id: "hi-8",
    lang: "hi",
    type: "purpose",
    parserFn: "parsePurpose",
    phrase: "पैसे जमा करने हैं",
    expected: "deposit",
  },
  {
    id: "hi-9",
    lang: "hi",
    type: "purpose",
    parserFn: "parsePurpose",
    phrase: "पैसे निकलवाने हैं",
    expected: "withdraw",
  },
  {
    id: "hi-10",
    lang: "hi",
    type: "notes",
    parserFn: "parseNotes",
    phrase: "पाँच सौ के बीस नोट",
    expected: { "500": 20 },
  },

  // Telugu (te)
  {
    id: "te-1",
    lang: "te",
    type: "digits",
    parserFn: "parseDigits",
    phrase: "ఐదు నాలుగు రెండు ఒకటి",
    expected: "5421",
  },
  {
    id: "te-2",
    lang: "te",
    type: "digits",
    parserFn: "parseDigits",
    phrase: "five four two one",
    expected: "5421",
  },
  {
    id: "te-3",
    lang: "te",
    type: "amount",
    parserFn: "parseAmount",
    phrase: "రెండు వేల ఐదు వందలు",
    expected: 2500,
  },
  {
    id: "te-4",
    lang: "te",
    type: "amount",
    parserFn: "parseAmount",
    phrase: "పన్నెండు వేల ఐదు వందలు",
    expected: 12500,
  },
  {
    id: "te-5",
    lang: "te",
    type: "amount",
    parserFn: "parseAmount",
    phrase: "లక్షన్నర",
    expected: 150000,
  },
  {
    id: "te-6",
    lang: "te",
    type: "yesno",
    parserFn: "parseYesNo",
    phrase: "అవునండి",
    expected: "yes",
  },
  {
    id: "te-7",
    lang: "te",
    type: "yesno",
    parserFn: "parseYesNo",
    phrase: "వద్దండి",
    expected: "no",
  },
  {
    id: "te-8",
    lang: "te",
    type: "purpose",
    parserFn: "parsePurpose",
    phrase: "డబ్బు జమ చేయాలి",
    expected: "deposit",
  },
  {
    id: "te-9",
    lang: "te",
    type: "purpose",
    parserFn: "parsePurpose",
    phrase: "డబ్బు డ్రా చేయాలి",
    expected: "withdraw",
  },
  {
    id: "te-10",
    lang: "te",
    type: "notes",
    parserFn: "parseNotes",
    phrase: "ఐదు వందల నోట్లు ఇరవై",
    expected: { "500": 20 },
  },

  // Tamil (ta)
  {
    id: "ta-1",
    lang: "ta",
    type: "digits",
    parserFn: "parseDigits",
    phrase: "ஐந்து நான்கு இரண்டு ஒன்று",
    expected: "5421",
  },
  {
    id: "ta-2",
    lang: "ta",
    type: "digits",
    parserFn: "parseDigits",
    phrase: "five four two one",
    expected: "5421",
  },
  {
    id: "ta-3",
    lang: "ta",
    type: "amount",
    parserFn: "parseAmount",
    phrase: "இரண்டாயிரத்து ஐநூறு",
    expected: 2500,
  },
  {
    id: "ta-4",
    lang: "ta",
    type: "amount",
    parserFn: "parseAmount",
    phrase: "பன்னிரண்டாயிரத்து ஐநூறு",
    expected: 12500,
  },
  {
    id: "ta-5",
    lang: "ta",
    type: "yesno",
    parserFn: "parseYesNo",
    phrase: "ஆமாங்க",
    expected: "yes",
  },
  { id: "ta-6", lang: "ta", type: "yesno", parserFn: "parseYesNo", phrase: "வேணாம்", expected: "no" },
  {
    id: "ta-7",
    lang: "ta",
    type: "purpose",
    parserFn: "parsePurpose",
    phrase: "பணம் போடணும்",
    expected: "deposit",
  },
  {
    id: "ta-8",
    lang: "ta",
    type: "purpose",
    parserFn: "parsePurpose",
    phrase: "பணம் எடுக்கணும்",
    expected: "withdraw",
  },
  {
    id: "ta-9",
    lang: "ta",
    type: "notes",
    parserFn: "parseNotes",
    phrase: "ஐநூறு ரூபாய் நோட்டு இருபது",
    expected: { "500": 20 },
  },

  // English (en)
  {
    id: "en-1",
    lang: "en",
    type: "digits",
    parserFn: "parseDigits",
    phrase: "five four two one",
    expected: "5421",
  },
  {
    id: "en-2",
    lang: "en",
    type: "amount",
    parserFn: "parseAmount",
    phrase: "twenty five hundred",
    expected: 2500,
  },
  {
    id: "en-3",
    lang: "en",
    type: "amount",
    parserFn: "parseAmount",
    phrase: "one lakh fifty thousand",
    expected: 150000,
  },
  { id: "en-4", lang: "en", type: "yesno", parserFn: "parseYesNo", phrase: "yes", expected: "yes" },
  { id: "en-5", lang: "en", type: "yesno", parserFn: "parseYesNo", phrase: "no", expected: "no" },
  {
    id: "en-6",
    lang: "en",
    type: "purpose",
    parserFn: "parsePurpose",
    phrase: "I want to deposit money",
    expected: "deposit",
  },
  {
    id: "en-7",
    lang: "en",
    type: "notes",
    parserFn: "parseNotes",
    phrase: "twenty notes of five hundred",
    expected: { "500": 20 },
  },
];

export function runLabParser(type: LabPhraseType, alternatives: string[], lang: Lang): unknown {
  switch (type) {
    case "digits":
      return parseDigits(alternatives, lang);
    case "amount":
      return parseAmount(alternatives, lang);
    case "yesno":
      return parseYesNo(alternatives, lang);
    case "purpose":
      return parsePurpose(alternatives, lang);
    case "notes":
      return parseNotes(alternatives, lang);
  }
}

function deepMatches(actual: unknown, expected: unknown): boolean {
  return JSON.stringify(actual) === JSON.stringify(expected);
}

interface LabAttemptRecord {
  target: LabTargetPhrase;
  alternatives: string[];
  actual: unknown;
  passed: boolean;
}

const LANG_LABELS: Record<Lang, string> = {
  hi: "हिन्दी (hi)",
  te: "తెలుగు (te)",
  ta: "தமிழ் (ta)",
  en: "English (en)",
};

const ALL_LANGS: readonly Lang[] = ["hi", "te", "en"];
const ALL_TYPES: readonly LabPhraseType[] = ["digits", "amount", "yesno", "purpose", "notes"];

// Never stores audio: only text transcripts and pass/fail counts in React memory.
export function VoiceLab() {
  const [selectedLang, setSelectedLang] = useState<Lang>("hi");
  const [mode, setMode] = useState<"guided" | "free">("guided");
  const [phraseIndex, setPhraseIndex] = useState(0);
  const [micState, setMicState] = useState<MicState>("idle");
  const [interimText, setInterimText] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastAlternatives, setLastAlternatives] = useState<string[]>([]);
  const [attempts, setAttempts] = useState<LabAttemptRecord[]>([]);
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);
  const [manualPhrase, setManualPhrase] = useState("");

  const engineRef = useRef<SpeechRecognitionEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = createBrowserSpeechEngine();
  }

  useEffect(() => {
    return () => {
      void engineRef.current?.cancel();
    };
  }, []);

  const langPhrases = useMemo(
    () => LAB_TARGET_PHRASES.filter((p) => p.lang === selectedLang),
    [selectedLang],
  );

  const currentTarget = langPhrases[phraseIndex] ?? langPhrases[0];
  const latestAttemptForCurrent = useMemo(() => {
    for (let i = attempts.length - 1; i >= 0; i -= 1) {
      if (attempts[i].target.id === currentTarget?.id) {
        return attempts[i];
      }
    }
    return null;
  }, [attempts, currentTarget]);

  const evaluateUtterance = (alternatives: string[]) => {
    setLastAlternatives(alternatives);
    setInterimText("");
    setErrorMessage(null);
    if (mode === "guided" && currentTarget) {
      const actual = runLabParser(currentTarget.type, alternatives, selectedLang);
      const passed = deepMatches(actual, currentTarget.expected);
      setAttempts((prev) => [...prev, { target: currentTarget, alternatives, actual, passed }]);
    }
  };

  const handleMicClick = async () => {
    const engine = engineRef.current;
    if (!engine) return;

    if (engine.isActive) {
      await engine.cancel();
      setMicState("idle");
      return;
    }

    setErrorMessage(null);
    setInterimText("");

    const expectType: ListenExpectType = mode === "free" ? "free" : currentTarget.type;
    const digitsNeeded =
      expectType === "digits" ? String(currentTarget.expected).length : undefined;

    try {
      const result = await engine.listen({
        lang: selectedLang,
        expect: expectType,
        digitsNeeded,
        onInterim: setInterimText,
        onState: (st) => setMicState(st),
      });
      evaluateUtterance(result.alternatives);
    } catch (err) {
      if (err instanceof SpeechInputFailure) {
        if (err.cancelled) {
          setMicState("idle");
          return;
        }
        setMicState("error");
        const translate = createTranslator(selectedLang);
        setErrorMessage(`${err.code}: ${translate(err.messageKey)}`);
      } else {
        setMicState("error");
        setErrorMessage("Recognition failed");
      }
    }
  };

  const copyToClipboard = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedNotice(label);
      window.setTimeout(() => setCopiedNotice(null), 2500);
    } catch {
      setCopiedNotice("Clipboard blocked — check permissions");
    }
  };

  const handleCopyFailures = () => {
    const failures = attempts.filter((a) => !a.passed);
    const jsonLines = failures
      .map((f) =>
        JSON.stringify({
          fn: f.target.parserFn,
          lang: f.target.lang,
          input: f.alternatives.length === 1 ? f.alternatives[0] : f.alternatives,
          expected: f.target.expected,
        }),
      )
      .join("\n");
    void copyToClipboard(
      jsonLines || "// No failures recorded in memory",
      `Copied ${failures.length} failure case(s) as JSONL`,
    );
  };

  const handleCopyResultsTable = () => {
    const lines: string[] = [
      "| Language | Status | Passed | Total | Accuracy |",
      "| --- | --- | --- | --- | --- |",
    ];
    for (const l of ALL_LANGS) {
      const subset = attempts.filter((a) => a.target.lang === l);
      const passedCount = subset.filter((a) => a.passed).length;
      const status = subset.length === 0 ? "beta (untested)" : "tested";
      const pct = subset.length === 0 ? "—" : `${Math.round((passedCount / subset.length) * 100)}%`;
      lines.push(`| ${LANG_LABELS[l]} | ${status} | ${passedCount} | ${subset.length} | ${pct} |`);
    }
    lines.push("", "| Type | Passed | Total | Accuracy |", "| --- | --- | --- | --- |");
    for (const tp of ALL_TYPES) {
      const subset = attempts.filter((a) => a.target.type === tp);
      const passedCount = subset.filter((a) => a.passed).length;
      const pct = subset.length === 0 ? "—" : `${Math.round((passedCount / subset.length) * 100)}%`;
      lines.push(`| ${tp} | ${passedCount} | ${subset.length} | ${pct} |`);
    }
    void copyToClipboard(lines.join("\n"), "Copied accuracy table to clipboard");
  };

  const freeModeParsed = useMemo(() => {
    if (lastAlternatives.length === 0) return null;
    return {
      parseDigits: parseDigits(lastAlternatives, selectedLang),
      parseAmount: parseAmount(lastAlternatives, selectedLang),
      parseYesNo: parseYesNo(lastAlternatives, selectedLang),
      parsePurpose: parsePurpose(lastAlternatives, selectedLang),
      parseNotes: parseNotes(lastAlternatives, selectedLang),
      parseCommand: parseCommand(lastAlternatives, selectedLang),
      isSensitive: isSensitive(lastAlternatives, selectedLang),
    };
  }, [lastAlternatives, selectedLang]);

  return (
    <main className="min-h-screen bg-[#FFFBF5] px-4 py-8 text-[#111827] md:px-10">
      <div className="mx-auto max-w-5xl space-y-8">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#E5E7EB] pb-6">
          <div>
            <p className="flex items-center gap-2 text-[20px] font-bold text-[#0A3678]">
              <BrandLogo size={24} className="shrink-0" />
              <span>Slip Saathi — Engineering Voice Lab (/lab)</span>
            </p>
            <h1 className="text-[34px] font-bold leading-snug md:text-[42px]">
              Real Speech &amp; Parser Accuracy Bench
            </h1>
            <p className="mt-1 text-[20px] text-[#4B5563]">
              Audio is never stored. Only live recognizer transcripts and parser accuracy stay in
              memory.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setMode("guided")}
              className={`kiosk-focus min-h-16 rounded-[20px] border-2 px-5 py-3 text-[20px] font-bold ${
                mode === "guided"
                  ? "border-[#0B3D91] bg-[#0B3D91] text-white"
                  : "border-[#0B3D91] bg-white text-[#0B3D91]"
              }`}
            >
              Target phrases
            </button>
            <button
              type="button"
              onClick={() => setMode("free")}
              className={`kiosk-focus min-h-16 rounded-[20px] border-2 px-5 py-3 text-[20px] font-bold ${
                mode === "free"
                  ? "border-[#0B3D91] bg-[#0B3D91] text-white"
                  : "border-[#0B3D91] bg-white text-[#0B3D91]"
              }`}
            >
              Free mode
            </button>
          </div>
        </header>

        <section aria-label="Language selector" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {ALL_LANGS.map((l) => (
            <button
              key={l}
              type="button"
              lang={l}
              onClick={() => {
                setSelectedLang(l);
                setPhraseIndex(0);
                setLastAlternatives([]);
              }}
              className={`kiosk-focus min-h-16 rounded-[20px] border-2 px-4 py-3 text-[22px] font-bold ${
                selectedLang === l
                  ? "border-[#0B3D91] bg-[#0B3D91] text-white"
                  : "border-[#E5E7EB] bg-white text-[#0B3D91]"
              }`}
            >
              {LANG_LABELS[l]}
            </button>
          ))}
        </section>

        {mode === "guided" && currentTarget && (
          <section className="rounded-[20px] border-2 border-[#0B3D91] bg-white p-6 md:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="rounded-[12px] bg-[#EFF6FF] px-4 py-1.5 text-[20px] font-bold text-[#0B3D91]">
                Phrase {phraseIndex + 1} of {langPhrases.length} • {currentTarget.parserFn}
              </span>
              <div className="flex gap-3">
                <button
                  type="button"
                  disabled={phraseIndex === 0}
                  onClick={() => setPhraseIndex((idx) => Math.max(0, idx - 1))}
                  className="kiosk-focus min-h-16 rounded-[20px] border-2 border-[#0B3D91] bg-white px-5 py-2 text-[20px] font-bold text-[#0B3D91]"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={phraseIndex >= langPhrases.length - 1}
                  onClick={() => setPhraseIndex((idx) => Math.min(langPhrases.length - 1, idx + 1))}
                  className="kiosk-focus min-h-16 rounded-[20px] border-2 border-[#0B3D91] bg-white px-5 py-2 text-[20px] font-bold text-[#0B3D91]"
                >
                  Next
                </button>
              </div>
            </div>

            <div className="mt-6 text-center">
              <p className="text-[20px] font-semibold text-[#4B5563]">Read aloud clearly:</p>
              <p
                lang={selectedLang}
                className="mt-3 break-words text-[38px] font-black leading-[1.3] text-[#111827] md:text-[50px]"
              >
                “{currentTarget.phrase}”
              </p>
              <p className="mt-3 text-[22px] font-bold text-[#0B3D91]">
                Expected: {JSON.stringify(currentTarget.expected)}
              </p>
            </div>

            <div className="mt-8 flex flex-col items-center">
              {interimText && (
                <p className="mb-4 rounded-[16px] border-2 border-[#F59E0B] bg-[#FFFBF5] px-5 py-3 text-[22px] font-semibold">
                  {interimText}
                </p>
              )}
              {errorMessage && (
                <p className="mb-4 flex items-center gap-2 rounded-[16px] border-2 border-[#B91C1C] bg-[#FEF2F2] px-5 py-3 text-[20px] font-bold text-[#B91C1C]">
                  <Icon name="warning" size={24} />
                  <span>{errorMessage}</span>
                </p>
              )}
              <MicButton
                micState={micState}
                statusLabel={`Mic state: ${micState}`}
                onClick={() => void handleMicClick()}
              />
            </div>

            {latestAttemptForCurrent && (
              <div
                className={`mt-8 rounded-[20px] border-2 p-5 ${
                  latestAttemptForCurrent.passed
                    ? "border-[#15803D] bg-[#F0FDF4]"
                    : "border-[#B91C1C] bg-[#FEF2F2]"
                }`}
              >
                <div className="flex items-center gap-3 text-[24px] font-bold">
                  <Icon
                    name={latestAttemptForCurrent.passed ? "check" : "warning"}
                    size={30}
                    className={latestAttemptForCurrent.passed ? "text-[#15803D]" : "text-[#B91C1C]"}
                  />
                  <span
                    className={latestAttemptForCurrent.passed ? "text-[#15803D]" : "text-[#B91C1C]"}
                  >
                    {latestAttemptForCurrent.passed ? "PASS" : "FAIL"}
                  </span>
                </div>
                <p className="mt-3 text-[20px] font-bold">Alternatives heard:</p>
                <ol className="mt-1 list-inside list-decimal space-y-1 text-[20px]">
                  {latestAttemptForCurrent.alternatives.map((alt, idx) => (
                    <li key={idx} className="break-words font-semibold">
                      {alt}
                    </li>
                  ))}
                </ol>
                <p className="mt-3 text-[20px]">
                  <strong>Parser returned:</strong>{" "}
                  <code>{JSON.stringify(latestAttemptForCurrent.actual)}</code>
                </p>
              </div>
            )}
          </section>
        )}

        {mode === "free" && (
          <section className="rounded-[20px] border-2 border-[#0B3D91] bg-white p-6 md:p-8">
            <h2 className="text-[28px] font-bold">
              Free speech inspection ({LANG_LABELS[selectedLang]})
            </h2>
            <div className="mt-6 flex flex-col items-center">
              {interimText && (
                <p className="mb-4 rounded-[16px] border-2 border-[#F59E0B] px-5 py-3 text-[22px] font-semibold">
                  {interimText}
                </p>
              )}
              {errorMessage && (
                <p
                  role="alert"
                  className="mb-4 flex items-center gap-2 rounded-[16px] border-2 border-[#B91C1C] bg-[#FEF2F2] px-5 py-3 text-[18px] font-bold text-[#B91C1C]"
                >
                  <Icon name="warning" size={22} className="shrink-0" />
                  <span>{errorMessage}</span>
                </p>
              )}
              <MicButton
                micState={micState}
                statusLabel={`Mic state: ${micState}`}
                onClick={() => void handleMicClick()}
              />
            </div>

            <form
              className="mt-6 flex flex-col gap-3 sm:flex-row"
              onSubmit={(e) => {
                e.preventDefault();
                if (manualPhrase.trim()) {
                  evaluateUtterance([manualPhrase.trim()]);
                }
              }}
            >
              <input
                type="text"
                value={manualPhrase}
                onChange={(e) => setManualPhrase(e.target.value)}
                placeholder="Or paste/type a transcript to inspect parsers…"
                className="kiosk-focus min-h-16 flex-1 rounded-[20px] border-2 border-[#4B5563] px-4 text-[20px]"
              />
              <button
                type="submit"
                className="kiosk-focus-on-primary min-h-16 rounded-[20px] bg-[#0B3D91] px-6 py-3 text-[20px] font-bold text-white"
              >
                Inspect
              </button>
            </form>

            {lastAlternatives.length > 0 && freeModeParsed && (
              <div className="mt-6 space-y-4 rounded-[20px] border-2 border-[#E5E7EB] bg-[#FFFBF5] p-5 text-[20px]">
                <div>
                  <strong>Recognizer alternatives:</strong>
                  <ol className="mt-1 list-inside list-decimal">
                    {lastAlternatives.map((alt, i) => (
                      <li key={i} className="break-words font-semibold">
                        {alt}
                      </li>
                    ))}
                  </ol>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {Object.entries(freeModeParsed).map(([fnName, output]) => (
                    <div
                      key={fnName}
                      className="rounded-[12px] border border-[#E5E7EB] bg-white p-3"
                    >
                      <p className="font-bold text-[#0B3D91]">{fnName}</p>
                      <p className="break-words font-semibold">{JSON.stringify(output)}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        <section className="rounded-[20px] border-2 border-[#E5E7EB] bg-white p-6 md:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="text-[28px] font-bold">Live Accuracy (in-memory only)</h2>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleCopyFailures}
                className="kiosk-focus min-h-16 rounded-[20px] border-2 border-[#B91C1C] bg-white px-5 py-3 text-[20px] font-bold text-[#B91C1C]"
              >
                Copy failures
              </button>
              <button
                type="button"
                onClick={handleCopyResultsTable}
                className="kiosk-focus-on-primary min-h-16 rounded-[20px] bg-[#0B3D91] px-5 py-3 text-[20px] font-bold text-white"
              >
                Copy results
              </button>
            </div>
          </div>

          {copiedNotice && (
            <p className="mt-3 text-[20px] font-bold text-[#15803D]">{copiedNotice}</p>
          )}

          <div className="mt-6 grid gap-6 md:grid-cols-2">
            <div className="overflow-x-auto">
              <h3 className="mb-2 text-[22px] font-bold text-[#0B3D91]">By language</h3>
              <table className="w-full border-collapse text-left text-[20px]">
                <thead>
                  <tr className="border-b-2 border-[#E5E7EB]">
                    <th className="py-2 pr-3">Language</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Score</th>
                    <th className="py-2">Accuracy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {ALL_LANGS.map((l) => {
                    const sub = attempts.filter((a) => a.target.lang === l);
                    const ok = sub.filter((a) => a.passed).length;
                    return (
                      <tr key={l}>
                        <td className="py-2.5 pr-3 font-bold">{LANG_LABELS[l]}</td>
                        <td className="py-2.5 pr-3 text-[#4B5563]">
                          {sub.length === 0 ? "beta (untested)" : "tested"}
                        </td>
                        <td className="py-2.5 pr-3">
                          {ok}/{sub.length}
                        </td>
                        <td className="py-2.5 font-bold">
                          {sub.length === 0 ? "—" : `${Math.round((ok / sub.length) * 100)}%`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto">
              <h3 className="mb-2 text-[22px] font-bold text-[#0B3D91]">By input type</h3>
              <table className="w-full border-collapse text-left text-[20px]">
                <thead>
                  <tr className="border-b-2 border-[#E5E7EB]">
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Score</th>
                    <th className="py-2">Accuracy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {ALL_TYPES.map((tp) => {
                    const sub = attempts.filter((a) => a.target.type === tp);
                    const ok = sub.filter((a) => a.passed).length;
                    return (
                      <tr key={tp}>
                        <td className="py-2.5 pr-3 font-bold capitalize">{tp}</td>
                        <td className="py-2.5 pr-3">
                          {ok}/{sub.length}
                        </td>
                        <td className="py-2.5 font-bold">
                          {sub.length === 0 ? "—" : `${Math.round((ok / sub.length) * 100)}%`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <PromptInspectorPanel lang={selectedLang} />
      </div>
    </main>
  );
}
