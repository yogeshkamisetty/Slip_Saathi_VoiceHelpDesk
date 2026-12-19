import { useMemo, useState } from "react";
import { BrandLogo } from "../../components/BrandLogo";
import { Icon } from "../../components/Icon";
import type { Lang, SlipData } from "../../types";
import {
  calculateDenominationSum,
  EMPTY_DENOMINATION_BREAKDOWN,
  hasDenominationMismatch,
  NOTE_2000_WARNING_TEXT,
  NOTE_DENOMINATIONS,
  type CashDenominationBreakdown,
} from "../../utils/denomination";
import { buildFamilyChecklistText } from "../../utils/familyChecklist";
import { formatIndianCurrency, getOrderedDenominations, maskAccountNumber } from "../../utils/format";
import { buildQrSvgPath, encodeQrMatrix } from "../../utils/qr";

export type SlipPrintPrivacyMode = "qr-masked" | "full";

export interface SlipPrintViewProps {
  data: SlipData;
  lang?: Lang;
  initialMode?: SlipPrintPrivacyMode;
  showControls?: boolean;
  panReminder?: boolean;
  onPrintClick?: () => void;
}

const WET_SIGN_WARNING: Record<Lang, string> = {
  en: "DO NOT SIGN AT HOME — Sign only in front of Bank Officer",
  te: "ఇంట్లో సంతకం చేయవద్దు — బ్యాంక్ ఆఫీసర్ ముందే సంతకం చేయండి",
  hi: "घर पर हस्ताक्षर न करें — बैंक अधिकारी के सामने ही हस्ताक्षर करें",
  ta: "வீட்டில் கையொப்பமிட வேண்டாம் — வங்கி அதிகாரியின் முன்னிலையில் கையொப்பமிடவும்",
};

function copyWithFallback(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text).then(
      () => true,
      () => textareaCopy(text),
    );
  }
  return Promise.resolve(textareaCopy(text));
}

function textareaCopy(text: string): boolean {
  if (typeof document === "undefined") return false;
  try {
    const el = document.createElement("textarea");
    el.value = text;
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

/**
 * Dual-mode single-page A5 printable bank slip + counterfoil + opaque QR verification code.
 * - `qr-masked` (DEFAULT for local xerox shops): masks account number (`XXXX XXXX 4521`).
 * - `full`: pre-fills full digits for home/trusted printing with a clear privacy warning.
 */
export function SlipPrintView({
  data,
  lang = "en",
  initialMode = "qr-masked",
  showControls = false,
  panReminder = false,
  onPrintClick,
}: SlipPrintViewProps) {
  const [privacyMode, setPrivacyMode] = useState<SlipPrintPrivacyMode>(initialMode);
  const [shareNote, setShareNote] = useState<string | undefined>();
  const [calcOpen, setCalcOpen] = useState(false);
  const [show2000NoteInfo, setShow2000NoteInfo] = useState(false);
  const [overrideAmount, setOverrideAmount] = useState<number | null>(null);
  const [breakdown, setBreakdown] = useState<CashDenominationBreakdown>(() => ({
    ...EMPTY_DENOMINATION_BREAKDOWN,
    "500": data.notes?.["500"] ?? 0,
    "200": data.notes?.["200"] ?? 0,
    "100": data.notes?.["100"] ?? 0,
    "50": data.notes?.["50"] ?? 0,
    "20": data.notes?.["20"] ?? 0,
    "10": data.notes?.["10"] ?? 0,
  }));

  const effectiveAmount = overrideAmount ?? data.amount;
  const denomSum = calculateDenominationSum(breakdown);
  const hasCalcRows = denomSum > 0;
  const denomMismatch =
    data.type === "deposit" && hasDenominationMismatch(breakdown, effectiveAmount);

  const cleanAccount = data.accountNumber.replace(/\s+/g, "");
  const displayedAccount =
    privacyMode === "qr-masked" ? maskAccountNumber(cleanAccount) : cleanAccount;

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
  const qrPayload = `SLIPSAATHI:T:${data.token || "DRAFT"}`;

  const qrSvg = useMemo(() => {
    const matrix = encodeQrMatrix(qrPayload);
    return buildQrSvgPath(matrix, 2);
  }, [qrPayload]);

  const handleCopyFamilyChecklist = async () => {
    const text = buildFamilyChecklistText({ ...data, amount: effectiveAmount }, lang);
    const ok = await copyWithFallback(text);
    setShareNote(
      ok
        ? "Masked Family Checklist copied (token + visit steps only, zero full account/ID digits)."
        : "Unable to copy automatically — please print or screenshot the checklist above.",
    );
    setTimeout(() => setShareNote(undefined), 3500);
  };

  const handleShare = async () => {
    const text = buildFamilyChecklistText({ ...data, amount: effectiveAmount }, lang);
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: `Slip Saathi ${data.token || ""}`, text });
        return;
      } catch {
        // User cancelled or unavailable
      }
    }
    await handleCopyFamilyChecklist();
  };

  return (
    <div className="space-y-4">
      {showControls && (
        <div className="mx-auto max-w-[148mm] space-y-3 rounded-[18px] border-2 border-[#DCE4EE] bg-white p-4 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[15px] font-black text-[#0A3678]">Print / Xerox Privacy Mode</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setPrivacyMode("qr-masked")}
                className={`kiosk-focus rounded-[10px] border-2 px-3 py-1.5 text-[13px] font-bold ${
                  privacyMode === "qr-masked"
                    ? "border-[#15803D] bg-[#DCFCE7] text-[#15803D]"
                    : "border-[#CBD5E1] bg-white text-[#334155]"
                }`}
              >
                QR-Masked (Xerox Safe)
              </button>
              <button
                type="button"
                onClick={() => setPrivacyMode("full")}
                className={`kiosk-focus rounded-[10px] border-2 px-3 py-1.5 text-[13px] font-bold ${
                  privacyMode === "full"
                    ? "border-[#D97706] bg-[#FEF3C7] text-[#92400E]"
                    : "border-[#CBD5E1] bg-white text-[#334155]"
                }`}
              >
                Full Pre-Filled (Home)
              </button>
            </div>
          </div>

          {privacyMode === "full" && (
            <div
              role="alert"
              className="rounded-[12px] border border-[#F59E0B] bg-[#FEF3C7] p-2.5 text-[13px] font-bold text-[#92400E]"
            >
              Privacy warning: Full account digits are visible. Delete the saved PDF from shared computers/xerox shops right after printing.
            </div>
          )}

          {data.type === "deposit" && (
            <div className="rounded-[12px] border border-[#DCE4EE] bg-[#F8FAFC] p-3">
              <button
                type="button"
                onClick={() => setCalcOpen((open) => !open)}
                className="flex w-full items-center justify-between text-left text-[14px] font-black text-[#0A3678]"
              >
                <span>Cash Note Count (Optional)</span>
                <span className="text-[12px] font-bold">
                  {hasCalcRows ? formatIndianCurrency(denomSum) : calcOpen ? "Hide" : "Open"}
                </span>
              </button>

              {calcOpen && (
                <div className="mt-3 space-y-2.5">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {NOTE_DENOMINATIONS.map((denom) => (
                      <label
                        key={denom}
                        className="flex flex-col rounded-[10px] border border-[#CBD5E1] bg-white p-2 text-[12px] font-bold"
                      >
                        <span>₹{denom} notes</span>
                        <input
                          type="number"
                          min={0}
                          max={999}
                          value={breakdown[denom]}
                          onChange={(e) => {
                            const val = Math.max(0, Math.floor(Number(e.target.value) || 0));
                            setBreakdown((prev) => ({ ...prev, [denom]: val }));
                          }}
                          className="mt-1 min-h-9 rounded-md border border-[#CBD5E1] px-2 text-[14px] font-black tabular-nums"
                        />
                      </label>
                    ))}
                    <label className="flex flex-col rounded-[10px] border border-[#CBD5E1] bg-white p-2 text-[12px] font-bold sm:col-span-2">
                      <span>Coins (total ₹)</span>
                      <input
                        type="number"
                        min={0}
                        max={5000}
                        value={breakdown.coins}
                        onChange={(e) => {
                          const val = Math.max(0, Math.floor(Number(e.target.value) || 0));
                          setBreakdown((prev) => ({ ...prev, coins: val }));
                        }}
                        className="mt-1 min-h-9 rounded-md border border-[#CBD5E1] px-2 text-[14px] font-black tabular-nums"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                    <span className="font-black text-[#0F172A]">
                      Total: {formatIndianCurrency(denomSum)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShow2000NoteInfo((v) => !v)}
                      className="rounded-md border border-[#D97706] bg-[#FEF3C7] px-2 py-1 text-[11px] font-bold text-[#92400E]"
                    >
                      Have ₹2,000 note?
                    </button>
                  </div>

                  {show2000NoteInfo && (
                    <p
                      role="alert"
                      className="rounded-[10px] border border-[#F59E0B] bg-[#FEF3C7] p-2 text-[12px] font-bold text-[#92400E]"
                    >
                      {NOTE_2000_WARNING_TEXT}
                    </p>
                  )}

                  {denomMismatch && (
                    <div
                      role="alert"
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#B91C1C] bg-[#FEF2F2] p-2 text-[12px] font-bold text-[#B91C1C]"
                    >
                      <span>
                        Mismatch: notes ({formatIndianCurrency(denomSum)}) ≠ deposit (
                        {formatIndianCurrency(effectiveAmount)}).
                      </span>
                      <button
                        type="button"
                        onClick={() => setOverrideAmount(denomSum)}
                        className="rounded-md bg-[#0A3678] px-2.5 py-1 text-[11px] font-bold text-white"
                      >
                        Use Sum as Amount
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="rounded-[12px] border border-[#BFDBFE] bg-[#EBF2FD] p-3 text-[13px] text-[#0F172A]">
            <p className="font-black text-[#0A3678]">Print &amp; Go to Bank Checklist</p>
            <ul className="mt-1 list-inside list-disc space-y-0.5 font-semibold">
              <li>Save / Print on A5 or A4 paper — do NOT fold or crease the QR code box.</li>
              <li>Carry your original passbook and valid ID proof (Aadhaar / Voter ID / PAN).</li>
              <li className="text-[#B91C1C]">
                Do NOT sign at home — sign or place thumbprint only in front of the bank officer.
              </li>
            </ul>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                if (onPrintClick) onPrintClick();
                else window.print();
              }}
              className="kiosk-focus-on-primary flex min-h-12 flex-1 items-center justify-center gap-2 rounded-[12px] bg-[#0A3678] px-4 py-2 text-[15px] font-bold text-white"
            >
              <Icon name="print" size={20} />
              <span>Save / Print PDF</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyFamilyChecklist()}
              className="kiosk-focus min-h-12 rounded-[12px] border-2 border-[#15803D] bg-[#F0FDF4] px-4 py-2 text-[14px] font-bold text-[#15803D]"
            >
              Copy Family Checklist
            </button>
            <button
              type="button"
              onClick={() => void handleShare()}
              className="kiosk-focus min-h-12 rounded-[12px] border-2 border-[#0A3678] bg-white px-4 py-2 text-[14px] font-bold text-[#0A3678]"
            >
              Share Summary
            </button>
          </div>
          {shareNote && <p className="text-[13px] font-bold text-[#15803D]">{shareNote}</p>}
        </div>
      )}

      <article
        aria-label={slipTitle}
        className="print-slip mx-auto w-full max-w-[148mm] border-2 border-black bg-white p-[6mm] text-black"
      >
        <header className="flex items-start justify-between gap-3 border-b-2 border-black pb-2.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <BrandLogo size={24} tone="mono" className="shrink-0" />
              <h1 className="break-words text-[20px] font-black leading-snug text-black">
                {data.bankName}
              </h1>
            </div>
            <p className="text-[15px] font-semibold text-black">
              {data.branchName} • Code: {data.branchCode}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <p className="text-[16px] font-black tracking-wide">{slipTitle}</p>
              {privacyMode === "qr-masked" && (
                <span className="inline-flex items-center gap-1 rounded border-2 border-[#15803D] bg-[#F0FDF4] px-2 py-0.5 text-[11px] font-black text-[#15803D] print:border-black print:bg-white print:text-black">
                  <Icon name="shield" size={12} />
                  QR-Masked Xerox Safe
                </span>
              )}
            </div>
            <p className="text-[13px] font-bold">
              Date: {data.date} • Mode: {privacyMode === "qr-masked" ? "QR-MASKED" : "FULL"}
            </p>
          </div>

          <div className="shrink-0 text-center">
            <svg
              width={76}
              height={76}
              viewBox={`0 0 ${qrSvg.viewBoxSize} ${qrSvg.viewBoxSize}`}
              role="img"
              aria-label={`Verification QR for ${data.token || "draft"}`}
              className="border border-black bg-white"
            >
              <rect width={qrSvg.viewBoxSize} height={qrSvg.viewBoxSize} fill="#ffffff" />
              <path d={qrSvg.path} fill="#000000" />
            </svg>
            <p className="mt-0.5 font-mono text-[11px] font-bold">{data.token || "DRAFT"}</p>
          </div>
        </header>

        <div className="mt-2.5">
          <p className="text-[15px] font-bold">Account Number</p>
          <div className="mt-1 flex flex-wrap">
            {displayedAccount.replace(/\s+/g, "").split("").map((ch, idx) => (
              <span
                key={idx}
                className="flex h-8 w-7 items-center justify-center border border-black text-[17px] font-bold"
              >
                {ch}
              </span>
            ))}
          </div>
        </div>

        <div className="mt-2.5 border-b border-black pb-2 text-[17px]">
          <strong>Name:</strong> <span className="break-words uppercase">{upperName}</span>
        </div>

        {data.fromPassbook && (
          <div className="mt-2 border border-black px-2 py-1 text-[14px] font-bold">
            Read from passbook photo — teller please verify original
          </div>
        )}

        {(panReminder || (data.type === "deposit" && effectiveAmount >= 50000)) && (
          <div className="mt-2 border border-black px-2 py-1 text-[14px] font-bold">
            PAN Card / Form 60 reminder: Cash deposit ≥ ₹50,000
          </div>
        )}

        {data.type !== "address" && (
          <div className="mt-2.5 space-y-1 text-[17px]">
            <p>
              <strong>Amount (in figures):</strong>{" "}
              <span className="font-black">{formatIndianCurrency(effectiveAmount)}</span>
            </p>
            <p className="break-words">
              <strong>Amount (in words):</strong> {data.amountWords}
            </p>
          </div>
        )}

        {data.type === "fd" && data.fdTenure && (
          <div className="mt-2 border border-black px-2.5 py-1.5 text-[16px]">
            <strong>FD Tenure / Period:</strong>{" "}
            <span className="font-black uppercase">{data.fdTenure}</span>
          </div>
        )}

        {data.type === "address" && data.newAddress && (
          <div className="mt-2 border-2 border-black px-2.5 py-2 text-[16px]">
            <p className="font-bold">Requested New Communication Address:</p>
            <p className="mt-0.5 break-words font-black uppercase">{data.newAddress}</p>
          </div>
        )}

        {data.type === "deposit" && (hasCalcRows || denominations.some((d) => (data.notes?.[d] ?? 0) > 0)) && (
          <table className="mt-2.5 w-full border-collapse text-[14px]">
            <thead>
              <tr>
                <th className="border border-black px-2 py-1 text-left">Note / Coin</th>
                <th className="border border-black px-2 py-1 text-center">Count</th>
                <th className="border border-black px-2 py-1 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {NOTE_DENOMINATIONS.map((denom) => {
                const count = breakdown[denom] ?? 0;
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
              {breakdown.coins > 0 && (
                <tr>
                  <td className="border border-black px-2 py-0.5">Coins</td>
                  <td className="border border-black px-2 py-0.5 text-center">—</td>
                  <td className="border border-black px-2 py-0.5 text-right">
                    {formatIndianCurrency(breakdown.coins)}
                  </td>
                </tr>
              )}
              <tr className="font-black">
                <td className="border border-black px-2 py-0.5" colSpan={2}>
                  Total
                </td>
                <td className="border border-black px-2 py-0.5 text-right">
                  {formatIndianCurrency(denomSum)}
                </td>
              </tr>
            </tbody>
          </table>
        )}

        <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
          <div className="text-[15px]">
            <p>
              <strong>Token:</strong> {data.token || "—"}
            </p>
            <p className="max-w-[68mm] text-[11px] font-semibold leading-tight">
              Pre-filled application form — subject to bank counter verification of original passbook, ID, OTP/balance, and wet signature/thumbprint.
            </p>
          </div>

          <div className="flex min-h-[26mm] max-w-[56mm] flex-col items-center justify-between border-2 border-[#B91C1C] bg-[#FEF2F2] p-2 text-center print:border-black print:bg-white">
            <span className="text-[10px] font-black leading-tight text-[#B91C1C] print:text-black">
              {WET_SIGN_WARNING[lang]}
            </span>
            <span className="mt-4 w-full border-t border-black pt-0.5 text-[11px] font-bold text-black">
              Wet Signature / Thumbprint
            </span>
          </div>
        </div>

        <div className="my-3 border-t-2 border-dashed border-black pt-1.5 text-center text-[12px] font-bold tracking-wider">
          ✂ — — — CUT / FOLD HERE (COUNTERFOIL BELOW) — — — ✂
        </div>

        <section aria-label="Customer counterfoil" className="text-[15px]">
          <h2 className="text-center text-[15px] font-black">
            CUSTOMER COUNTERFOIL ({slipTitle})
          </h2>
          <p className="mt-1 break-words">
            <strong>{data.bankName}</strong> — {data.branchName} ({data.date})
          </p>
          <div className="mt-1 flex flex-wrap justify-between gap-2">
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
                  <strong>Amount:</strong> {formatIndianCurrency(effectiveAmount)}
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
    </div>
  );
}
