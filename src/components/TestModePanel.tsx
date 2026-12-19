import { useState } from "react";

export interface TestModeSample {
  label: string;
  text: string;
}

export interface TestModePanelProps {
  samples: TestModeSample[];
  onSubmit: (text: string) => void;
  onSwitchToVoice?: () => void;
}

export function TestModePanel({ samples, onSubmit, onSwitchToVoice }: TestModePanelProps) {
  const [customText, setCustomText] = useState("");

  return (
    <section
      aria-label="Test voice input"
      className="mx-auto w-full max-w-3xl rounded-[20px] border-2 border-dashed border-[#4B5563] bg-white p-5 md:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[22px] font-bold leading-snug text-[#111827]">Simulated speech input</h2>
        {onSwitchToVoice && (
          <button
            type="button"
            onClick={onSwitchToVoice}
            className="kiosk-focus min-h-10 rounded-[12px] border-2 border-[#15803D] bg-[#F0FDF4] px-3.5 py-1.5 text-[14px] font-bold text-[#15803D] hover:bg-[#DCFCE7]"
          >
            Switch to Voice Mode / Retry Mic
          </button>
        )}
      </div>

      {samples.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-3">
          {samples.map((sample) => (
            <button
              key={`${sample.label}-${sample.text}`}
              type="button"
              onClick={() => onSubmit(sample.text)}
              className="kiosk-focus min-h-16 rounded-[20px] border-2 border-[#0B3D91] bg-[#FFFBF5] px-5 py-3 text-left text-[20px] font-bold leading-snug text-[#0B3D91] hover:bg-[#EFF6FF]"
            >
              {sample.label}
            </button>
          ))}
        </div>
      )}

      <form
        className="mt-4 flex flex-col gap-3 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault();
          const trimmed = customText.trim();
          if (trimmed) {
            onSubmit(trimmed);
            setCustomText("");
          }
        }}
      >
        <input
          type="text"
          value={customText}
          onChange={(event) => setCustomText(event.target.value)}
          aria-label="Type simulated utterance"
          placeholder="Type spoken phrase…"
          className="kiosk-focus min-h-16 flex-1 rounded-[20px] border-2 border-[#4B5563] bg-white px-4 text-[20px] text-[#111827]"
        />
        <button
          type="submit"
          className="kiosk-focus-on-primary min-h-16 rounded-[20px] border-2 border-[#0B3D91] bg-[#0B3D91] px-6 py-3 text-[20px] font-bold text-white hover:bg-[#082f70]"
        >
          Send phrase
        </button>
      </form>
    </section>
  );
}
