import type { Notes, TFn } from "../types";
import { formatIndianCurrency, getOrderedDenominations, translateLabel } from "../utils/format";
import { Icon } from "./Icon";

export interface NotesEditorProps {
  t: TFn;
  notes: Notes;
  onChange: (notes: Notes) => void;
  total: number;
  expected: number;
}

export function NotesEditor({ t, notes, onChange, total, expected }: NotesEditorProps) {
  const denominations = getOrderedDenominations(notes);
  const matches = total === expected;
  const minusText = translateLabel(t, "minus", "Remove one note of");
  const plusText = translateLabel(t, "plus", "Add one note of");
  const runningTotalLabel = translateLabel(t, "runningTotal", "Running total");
  const matchStatusLabel = matches
    ? translateLabel(t, "matches", "Matches total amount")
    : translateLabel(t, "doesNotMatch", "Does not match amount");

  const updateCount = (denom: (typeof denominations)[number], next: number) => {
    onChange({
      ...notes,
      [denom]: Math.max(0, next),
    });
  };

  return (
    <div className="mx-auto w-full max-w-3xl">
      <div className="space-y-3">
        {denominations.map((denom) => {
          const count = notes[denom] ?? 0;
          const rowValue = Number(denom) * count;
          return (
            <div
              key={denom}
              className="flex flex-wrap items-center justify-between gap-4 rounded-[20px] border-2 border-[#E5E7EB] bg-white px-4 py-3 md:px-6"
            >
              <div className="min-w-[140px]">
                <p className="text-[26px] font-bold leading-snug text-[#111827]">₹{denom}</p>
                <p className="text-[20px] font-semibold text-[#4B5563]">
                  = {formatIndianCurrency(rowValue)}
                </p>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={count === 0}
                  aria-label={`${minusText} ₹${denom}`}
                  onClick={() => updateCount(denom, count - 1)}
                  className="kiosk-focus flex min-h-16 min-w-16 items-center justify-center rounded-[20px] border-2 border-[#0B3D91] bg-white text-[34px] font-bold leading-none text-[#0B3D91] hover:bg-[#EFF6FF]"
                >
                  −
                </button>

                <span
                  aria-live="polite"
                  className="min-w-[56px] text-center text-[28px] font-bold text-[#111827]"
                >
                  {count}
                </span>

                <button
                  type="button"
                  aria-label={`${plusText} ₹${denom}`}
                  onClick={() => updateCount(denom, count + 1)}
                  className="kiosk-focus-on-primary flex min-h-16 min-w-16 items-center justify-center rounded-[20px] border-2 border-[#0B3D91] bg-[#0B3D91] text-[34px] font-bold leading-none text-white hover:bg-[#082f70]"
                >
                  +
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div
        role="status"
        aria-live="polite"
        className={`mt-6 flex flex-wrap items-center justify-between gap-4 rounded-[20px] border-2 p-5 md:p-6 ${
          matches ? "border-[#15803D] bg-[#F0FDF4]" : "border-[#B91C1C] bg-[#FEF2F2]"
        }`}
      >
        <div>
          <p className="text-[20px] font-semibold text-[#4B5563]">{runningTotalLabel}</p>
          <p className="mt-1 break-words text-[30px] font-bold leading-snug text-[#111827] md:text-[34px]">
            {formatIndianCurrency(total)} / {formatIndianCurrency(expected)}
          </p>
        </div>

        <div
          className={`flex items-center gap-2.5 text-[22px] font-bold leading-snug ${
            matches ? "text-[#15803D]" : "text-[#B91C1C]"
          }`}
        >
          <Icon name={matches ? "check" : "warning"} size={32} className="shrink-0" />
          <span className="break-words">{matchStatusLabel}</span>
        </div>
      </div>
    </div>
  );
}
