import type { SlipData } from "../types";
import { formatIndianCurrency, getOrderedDenominations, maskAccountNumber } from "../utils/format";
import { BrandLogo } from "./BrandLogo";

export interface SlipPrintProps {
  data: SlipData;
}

export function SlipPrint({ data }: SlipPrintProps) {
  const cleanAccount = data.accountNumber.replace(/\s+/g, "");
  const slipTitle =
    data.type === "deposit"
      ? "CASH DEPOSIT SLIP"
      : data.type === "withdraw"
        ? "CASH WITHDRAWAL SLIP"
        : data.type === "fd"
          ? "FIXED DEPOSIT (FD) APPLICATION FORM"
          : "ADDRESS CHANGE REQUEST FORM";
  const denominations = getOrderedDenominations(data.notes);
  const upperName = data.name.toUpperCase();

  return (
    <article
      aria-label={slipTitle}
      className="print-slip mx-auto w-full max-w-[148mm] border-2 border-black bg-white p-[6mm] text-black"
    >
      <header className="border-b-2 border-black pb-3 text-center">
        <div className="flex items-center justify-center gap-2.5">
          <BrandLogo size={26} tone="mono" className="shrink-0" />
          <h1 className="break-words text-[24px] font-black leading-snug text-black">
            {data.bankName}
          </h1>
        </div>
        <p className="mt-1 break-words text-[20px] font-semibold text-black">
          {data.branchName} • Code: {data.branchCode}
        </p>
      </header>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-b border-black pb-2 text-[20px]">
        <p className="font-black tracking-wide">{slipTitle}</p>
        <p>
          <strong>Date:</strong> {data.date}
        </p>
      </div>

      <div className="mt-3">
        <p className="text-[20px] font-bold">Account Number</p>
        <div className="mt-1.5 flex flex-wrap">
          {cleanAccount.split("").map((digit, index) => (
            <span
              key={index}
              className="flex h-9 w-8 items-center justify-center border border-black text-[20px] font-bold"
            >
              {digit}
            </span>
          ))}
        </div>
      </div>

      <div className="mt-3 border-b border-black pb-2 text-[20px]">
        <strong>Name:</strong> <span className="break-words uppercase">{upperName}</span>
      </div>

      {data.fromPassbook && (
        <div className="mt-2.5 border border-black px-2.5 py-1.5 text-[20px] font-bold">
          Read from passbook photo - teller please verify
        </div>
      )}

      {data.type !== "address" && (
        <div className="mt-3 space-y-1.5 text-[20px]">
          <p>
            <strong>Amount (in figures):</strong>{" "}
            <span className="font-black">{formatIndianCurrency(data.amount)}</span>
          </p>
          <p className="break-words">
            <strong>Amount (in words):</strong> {data.amountWords}
          </p>
        </div>
      )}

      {data.type === "fd" && data.fdTenure && (
        <div className="mt-3 border border-black px-3 py-2 text-[20px]">
          <strong>Fixed Deposit Tenure / Period:</strong>{" "}
          <span className="font-black uppercase">{data.fdTenure}</span>
        </div>
      )}

      {data.type === "address" && data.newAddress && (
        <div className="mt-3 border-2 border-black px-3 py-2.5 text-[20px]">
          <p className="font-bold">Requested New Communication Address:</p>
          <p className="mt-1 break-words font-black uppercase">{data.newAddress}</p>
        </div>
      )}

      {data.type === "deposit" && (
        <table className="mt-3 w-full border-collapse text-[20px]">
          <thead>
            <tr>
              <th className="border border-black px-2 py-1 text-left">Note</th>
              <th className="border border-black px-2 py-1 text-center">Count</th>
              <th className="border border-black px-2 py-1 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {denominations.map((denom) => {
              const count = data.notes?.[denom] ?? 0;
              return (
                <tr key={denom}>
                  <td className="border border-black px-2 py-0.5">₹{denom}</td>
                  <td className="border border-black px-2 py-0.5 text-center">
                    {count > 0 ? count : "—"}
                  </td>
                  <td className="border border-black px-2 py-0.5 text-right">
                    {count > 0 ? formatIndianCurrency(count * Number(denom)) : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div className="text-[20px]">
          <p>
            <strong>Token:</strong> {data.token || "—"}
          </p>
        </div>

        <div className="flex min-h-[30mm] min-w-[40mm] items-end justify-center border-2 border-black p-2 text-center text-[20px] font-semibold">
          Signature / Thumb Impression
        </div>
      </div>

      <div className="my-4 border-t-2 border-dashed border-black pt-2 text-center text-[20px] font-bold">
        CUT ALONG DASHED LINE
      </div>

      <section aria-label="Customer counterfoil" className="text-[20px]">
        <h2 className="text-center text-[20px] font-black">CUSTOMER COUNTERFOIL ({slipTitle})</h2>
        <p className="mt-1.5 break-words">
          <strong>{data.bankName}</strong> — {data.branchName} ({data.date})
        </p>
        <div className="mt-1.5 flex flex-wrap justify-between gap-2">
          <span>
            <strong>Account:</strong> {maskAccountNumber(data.accountNumber)}
          </span>
          <span>
            {data.type === "address" ? (
              <>
                <strong>Request:</strong> Address Change
              </>
            ) : (
              <>
                <strong>Amount:</strong> {formatIndianCurrency(data.amount)}
                {data.type === "fd" && data.fdTenure ? ` (${data.fdTenure})` : ""}
              </>
            )}
          </span>
        </div>
        <div className="mt-1 flex flex-wrap justify-between gap-2">
          <span>
            <strong>Name:</strong> {upperName}
          </span>
          <span>
            <strong>Token:</strong> {data.token || "—"}
          </span>
        </div>
      </section>
    </article>
  );
}
