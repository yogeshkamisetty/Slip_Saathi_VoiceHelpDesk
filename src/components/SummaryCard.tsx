import type { SlipData, TFn } from "../types";
import {
  ALL_DENOMINATIONS,
  formatIndianCurrency,
  maskAccountNumber,
  translateLabel,
} from "../utils/format";
import { BrandLogo } from "./BrandLogo";
import { Icon } from "./Icon";

export interface SummaryCardProps {
  t: TFn;
  data: SlipData;
  otpVerified?: boolean;
  onPrint: () => void;
  onChange: () => void;
}

export function SummaryCard({ t, data, otpVerified = false, onPrint, onChange }: SummaryCardProps) {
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
  const isHighValueWithdraw = data.type === "withdraw" && data.amount > 50000;

  return (
    <div className="kiosk-card mx-auto w-full max-w-3xl overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#DCE4EE] bg-[#EBF2FD] px-5 py-4 md:px-7">
        <div className="flex items-center gap-3">
          <BrandLogo size={30} className="shrink-0" />
          <div>
            <p className="text-[14px] font-bold uppercase tracking-wider text-[#0A3678]">
              {data.bankName} • {data.branchCode}
            </p>
            <p className="text-[20px] font-black text-[#0F172A]">{data.branchName}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {otpVerified && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#15803D] bg-[#F0FDF4] px-3 py-1 text-[14px] font-bold text-[#15803D]">
              <Icon name="shield" size={16} />
              <span>{t("ui.otpVerifiedBadge")}</span>
            </span>
          )}
          <span className="rounded-full border border-[#DCE4EE] bg-white px-3 py-1 text-[14px] font-bold tabular-nums text-[#475569]">
            {data.date}
          </span>
        </div>
      </div>

      <div className="p-5 md:p-8">
        {isHighValueWithdraw && (
          <div className="mb-4 flex items-center gap-2.5 rounded-[14px] border border-[#F59E0B] bg-[#FEF3C7] px-4 py-3 text-[16px] font-bold text-[#92400E]">
            <Icon name="warning" size={22} className="shrink-0" />
            <span>{t("ui.highValueNotice")}</span>
          </div>
        )}

        <dl className="divide-y divide-[#E2E8F0]">
          <div className="grid gap-1 py-4 sm:grid-cols-[220px_1fr] sm:items-center sm:gap-4">
            <dt className="text-[19px] font-semibold text-[#475569]">{typeLabel}</dt>
            <dd className="flex items-center gap-2.5 text-[23px] font-black text-[#0A3678]">
              <Icon name={data.type} size={26} className="shrink-0" />
              <span className="break-words">{typeValue}</span>
            </dd>
          </div>

          <div className="grid gap-1 py-4 sm:grid-cols-[220px_1fr] sm:items-center sm:gap-4">
            <dt className="text-[19px] font-semibold text-[#475569]">{accountLabel}</dt>
            <dd className="break-words text-[25px] font-black tracking-wide tabular-nums text-[#0F172A]">
              {maskAccountNumber(data.accountNumber)}
            </dd>
          </div>

          <div className="grid gap-1 py-4 sm:grid-cols-[220px_1fr] sm:items-center sm:gap-4">
            <dt className="text-[19px] font-semibold text-[#475569]">{nameLabel}</dt>
            <dd className="break-words text-[25px] font-black text-[#0F172A]">{data.name}</dd>
          </div>

          {data.type !== "address" && (
            <div className="grid gap-1 py-4 sm:grid-cols-[220px_1fr] sm:items-start sm:gap-4">
              <dt className="text-[19px] font-semibold text-[#475569]">{amountLabel}</dt>
              <dd>
                <p className="break-words text-[30px] font-black leading-snug tabular-nums text-[#0A3678]">
                  {formatIndianCurrency(data.amount)}
                </p>
                {data.amountWords && (
                  <p className="mt-1 break-words text-[19px] font-semibold leading-relaxed text-[#475569]">
                    {data.amountWords}
                  </p>
                )}
              </dd>
            </div>
          )}

          {data.type === "fd" && data.fdTenure && (
            <div className="grid gap-1 py-4 sm:grid-cols-[220px_1fr] sm:items-center sm:gap-4">
              <dt className="text-[19px] font-semibold text-[#475569]">{fdTenureLabel}</dt>
              <dd className="break-words text-[25px] font-black text-[#0A3678]">
                {data.fdTenure}
              </dd>
            </div>
          )}

          {data.type === "address" && data.newAddress && (
            <div className="grid gap-1 py-4 sm:grid-cols-[220px_1fr] sm:items-start sm:gap-4">
              <dt className="text-[19px] font-semibold text-[#475569]">{newAddressLabel}</dt>
              <dd className="break-words text-[22px] font-bold leading-snug text-[#0F172A]">
                {data.newAddress}
              </dd>
            </div>
          )}

          {data.type === "deposit" && noteEntries.length > 0 && (
            <div className="grid gap-2 py-4 sm:grid-cols-[220px_1fr] sm:items-start sm:gap-4">
              <dt className="text-[19px] font-semibold text-[#475569]">{notesLabel}</dt>
              <dd className="flex flex-wrap gap-2">
                {noteEntries.map((denom) => (
                  <span
                    key={denom}
                    className="rounded-[12px] border border-[#0A3678]/30 bg-[#EBF2FD] px-3.5 py-1.5 text-[18px] font-bold tabular-nums text-[#0F172A]"
                  >
                    ₹{denom} × {data.notes?.[denom]}
                  </span>
                ))}
              </dd>
            </div>
          )}
        </dl>

        <div className="mt-7 grid grid-cols-1 gap-4 border-t-2 border-dashed border-[#CBD5E1] pt-6 sm:grid-cols-2">
          <button
            type="button"
            onClick={onPrint}
            className="kiosk-focus-on-primary flex min-h-[76px] items-center justify-center gap-3 rounded-[20px] border-2 border-[#0A3678] bg-gradient-to-b from-[#0F4C9C] to-[#0A3678] px-6 py-4 text-[23px] font-bold leading-snug text-white shadow-[0_8px_20px_rgb(10_54_120/20%)] transition-all hover:-translate-y-0.5 active:translate-y-0"
          >
            <Icon name="print" size={28} className="shrink-0" />
            <span className="break-words">{printLabel}</span>
          </button>

          <button
            type="button"
            onClick={onChange}
            className="kiosk-focus flex min-h-[76px] items-center justify-center gap-3 rounded-[20px] border-2 border-[#0A3678] bg-white px-6 py-4 text-[23px] font-bold leading-snug text-[#0A3678] transition-colors hover:bg-[#EBF2FD]"
          >
            <Icon name="edit" size={28} className="shrink-0" />
            <span className="break-words">{changeLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
