import { formatIndianCurrency } from "../utils/format";

export interface AmountDisplayProps {
  amount: number;
  words?: string;
}

export function AmountDisplay({ amount, words }: AmountDisplayProps) {
  return (
    <div className="mx-auto max-w-3xl rounded-[20px] border-2 border-[#E5E7EB] bg-white px-6 py-8 text-center">
      <p className="break-words text-[48px] font-black leading-tight text-[#0B3D91] md:text-[72px]">
        {formatIndianCurrency(amount)}
      </p>
      {words && (
        <p className="mt-4 break-words text-[24px] font-semibold leading-relaxed text-[#4B5563] md:text-[28px]">
          {words}
        </p>
      )}
    </div>
  );
}
