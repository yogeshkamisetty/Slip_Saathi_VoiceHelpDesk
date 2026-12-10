import { formatIndianCurrency } from "../utils/format";

export interface AmountDisplayProps {
  amount: number;
  words?: string;
}

export function AmountDisplay({ amount, words }: AmountDisplayProps) {
  return (
    <div className="kiosk-card mx-auto max-w-3xl px-6 py-8 text-center">
      <p className="break-words text-[46px] font-black leading-tight tabular-nums text-[#0A3678] md:text-[68px]">
        {formatIndianCurrency(amount)}
      </p>
      {words && (
        <p className="mt-3 break-words text-[22px] font-semibold leading-relaxed text-[#475569] md:text-[26px]">
          {words}
        </p>
      )}
    </div>
  );
}
