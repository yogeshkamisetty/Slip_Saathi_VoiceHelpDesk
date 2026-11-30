import type { SlipData, TFn } from "../types";
import {
  ALL_DENOMINATIONS,
  formatIndianCurrency,
  maskAccountNumber,
  translateLabel,
} from "../utils/format";
import { Icon } from "./Icon";

export interface SummaryCardProps {
  t: TFn;
  data: SlipData;
  onPrint: () => void;
  onChange: () => void;
}

export function SummaryCard({ t, data, onPrint, onChange }: SummaryCardProps) {
  const typeLabel = translateLabel(t, "type", "Slip type");
  const typeValue =
    data.type === "deposit"
      ? translateLabel(t, "deposit", "Cash deposit")
      : data.type === "withdraw"
        ? translateLabel(t, "withdraw", "Cash withdrawal")
        : data.type === "fd"
          ? translateLabel(t, "fd", "Fixed Deposit (FD)")
          : translateLabel(t, "address", "Address change");
  const accountLabel = translateLabel(t, "accountNumber", "Account number");
  const nameLabel = translateLabel(t, "name", "Customer name");
  const amountLabel = translateLabel(t, "amount", "Amount");
  const notesLabel = translateLabel(t, "notes", "Notes");
  const fdTenureLabel = translateLabel(t, "fdTenure", "FD period");
  const newAddressLabel = translateLabel(t, "newAddress", "New address");
  const printLabel = translateLabel(t, "print", "Print");
  const changeLabel = translateLabel(t, "change", "Change");

  const noteEntries = ALL_DENOMINATIONS.filter((denom) => (data.notes?.[denom] ?? 0) > 0);

  return (
    <div className="mx-auto w-full max-w-3xl rounded-[20px] border-2 border-[#E5E7EB] bg-white p-5 md:p-8">
      <dl className="divide-y-2 divide-[#E5E7EB]">
        <div className="grid gap-1 py-4 sm:grid-cols-[220px_1fr] sm:items-center sm:gap-4">
          <dt className="text-[20px] font-semibold text-[#4B5563]">{typeLabel}</dt>
          <dd className="flex items-center gap-2.5 text-[24px] font-bold text-[#0B3D91]">
            <Icon name={data.type} size={28} className="shrink-0" />
            <span className="break-words">{typeValue}</span>
          </dd>
        </div>

        <div className="grid gap-1 py-4 sm:grid-cols-[220px_1fr] sm:items-center sm:gap-4">
          <dt className="text-[20px] font-semibold text-[#4B5563]">{accountLabel}</dt>
          <dd className="break-words text-[26px] font-bold tracking-wide text-[#111827]">
            {maskAccountNumber(data.accountNumber)}
          </dd>
        </div>

        <div className="grid gap-1 py-4 sm:grid-cols-[220px_1fr] sm:items-center sm:gap-4">
          <dt className="text-[20px] font-semibold text-[#4B5563]">{nameLabel}</dt>
          <dd className="break-words text-[26px] font-bold text-[#111827]">{data.name}</dd>
        </div>

        {data.type !== "address" && (
          <div className="grid gap-1 py-4 sm:grid-cols-[220px_1fr] sm:items-start sm:gap-4">
            <dt className="text-[20px] font-semibold text-[#4B5563]">{amountLabel}</dt>
            <dd>
              <p className="break-words text-[30px] font-black leading-snug text-[#0B3D91]">
                {formatIndianCurrency(data.amount)}
              </p>
              {data.amountWords && (
                <p className="mt-1 break-words text-[20px] font-semibold leading-relaxed text-[#4B5563]">
                  {data.amountWords}
                </p>
              )}
            </dd>
          </div>
        )}

        {data.type === "fd" && data.fdTenure && (
          <div className="grid gap-1 py-4 sm:grid-cols-[220px_1fr] sm:items-center sm:gap-4">
            <dt className="text-[20px] font-semibold text-[#4B5563]">{fdTenureLabel}</dt>
            <dd className="break-words text-[26px] font-bold text-[#0B3D91]">{data.fdTenure}</dd>
          </div>
        )}

        {data.type === "address" && data.newAddress && (
          <div className="grid gap-1 py-4 sm:grid-cols-[220px_1fr] sm:items-start sm:gap-4">
            <dt className="text-[20px] font-semibold text-[#4B5563]">{newAddressLabel}</dt>
            <dd className="break-words text-[24px] font-bold leading-snug text-[#111827]">
              {data.newAddress}
            </dd>
          </div>
        )}

        {data.type === "deposit" && noteEntries.length > 0 && (
          <div className="grid gap-2 py-4 sm:grid-cols-[220px_1fr] sm:items-start sm:gap-4">
            <dt className="text-[20px] font-semibold text-[#4B5563]">{notesLabel}</dt>
            <dd className="flex flex-wrap gap-2.5">
              {noteEntries.map((denom) => (
                <span
                  key={denom}
                  className="rounded-[12px] border border-[#0B3D91] bg-[#EFF6FF] px-3.5 py-1.5 text-[20px] font-bold text-[#111827]"
                >
                  ₹{denom} × {data.notes?.[denom]}
                </span>
              ))}
            </dd>
          </div>
        )}
      </dl>

      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <button
          type="button"
          onClick={onPrint}
          className="kiosk-focus-on-primary flex min-h-[76px] items-center justify-center gap-3 rounded-[20px] border-2 border-[#0B3D91] bg-[#0B3D91] px-6 py-4 text-[24px] font-bold leading-snug text-white hover:bg-[#082f70]"
        >
          <Icon name="print" size={30} className="shrink-0" />
          <span className="break-words">{printLabel}</span>
        </button>

        <button
          type="button"
          onClick={onChange}
          className="kiosk-focus flex min-h-[76px] items-center justify-center gap-3 rounded-[20px] border-2 border-[#0B3D91] bg-white px-6 py-4 text-[24px] font-bold leading-snug text-[#0B3D91] hover:bg-[#EFF6FF]"
        >
          <Icon name="edit" size={30} className="shrink-0" />
          <span className="break-words">{changeLabel}</span>
        </button>
      </div>
    </div>
  );
}
