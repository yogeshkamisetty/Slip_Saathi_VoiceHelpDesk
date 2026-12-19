import { redactLongDigitRunsPreserveAmounts } from "../../shared/privacyScrubber";
import type { Lang, SlipData } from "../types";
import { formatIndianCurrency } from "./format";

function maskLast4(account: string): string {
  const digits = account.replace(/\D/g, "");
  if (!digits) return "XXXX";
  return `XXXX ${digits.slice(-4)}`;
}

/**
 * Generates a privacy-safe plain-text "Family Helper" bank visit checklist.
 * STRICT PRIVACY: never includes full account numbers, mobile numbers, addresses, or IDs.
 */
export function buildFamilyChecklistText(data: SlipData, lang: Lang): string {
  const formLabel =
    data.type === "deposit"
      ? "Cash Deposit Slip"
      : data.type === "withdraw"
        ? "Cash Withdrawal Slip"
        : data.type === "fd"
          ? "Fixed Deposit (FD) Request"
          : "Address Change Request";

  const token = data.token || "DRAFT";
  const amountLine =
    data.type === "address" ? "Profile Update" : formatIndianCurrency(data.amount);
  const maskedAcc = maskLast4(data.accountNumber);
  const panNeeded = data.type === "deposit" && data.amount >= 50_000;

  let text: string;
  if (lang === "te") {
    text = [
      `Slip Saathi — కుటుంబ సహాయ చెక్‌లిస్ట్`,
      `ఫారమ్: ${formLabel}`,
      `టోకెన్ ID: ${token} | శాఖ: ${data.branchCode} | తేదీ: ${data.date}`,
      `ఖాతా (మాస్క్): ${maskedAcc} | మొత్తం: ${amountLine}`,
      ``,
      `బ్యాంకుకు తీసుకెళ్ళాల్సినవి:`,
      `1) ఒరిజినల్ పాస్‌బుక్`,
      `2) గుర్తింపు కార్డు (ఆధార్ / ఓటర్ ID)${panNeeded ? " + PAN లేదా Form 60" : ""}`,
      `3) ప్రింట్ చేసిన QR పేజీ (QR కోడ్ మడవకండి)`,
      `ముఖ్య గమనిక: ఇంట్లో సంతకం చేయవద్దు — బ్యాంక్ ఆఫీసర్ ముందే సంతకం లేదా వేలిముద్ర వేయండి.`,
    ].join("\n");
  } else if (lang === "hi") {
    text = [
      `Slip Saathi — परिवार सहायता चेकलिस्ट`,
      `फॉर्म: ${formLabel}`,
      `टोकन ID: ${token} | शाखा: ${data.branchCode} | तारीख: ${data.date}`,
      `खाता (मास्क्ड): ${maskedAcc} | राशि: ${amountLine}`,
      ``,
      `बैंक ले जाने की चीज़ें:`,
      `1) मूल पासबुक`,
      `2) पहचान पत्र (आधार / वोटर ID)${panNeeded ? " + PAN या फॉर्म 60" : ""}`,
      `3) प्रिंट किया हुआ QR पेज (QR कोड न मोड़ें)`,
      `महत्वपूर्ण: घर पर हस्ताक्षर न करें — बैंक अधिकारी के सामने ही हस्ताक्षर या अँगूठा लगाएँ।`,
    ].join("\n");
  } else {
    text = [
      `Slip Saathi — Family Helper Checklist`,
      `Form: ${formLabel}`,
      `Token ID: ${token} | Branch: ${data.branchCode} | Date: ${data.date}`,
      `Account (Masked): ${maskedAcc} | Amount: ${amountLine}`,
      ``,
      `What to carry to the bank:`,
      `1) Original passbook`,
      `2) Valid ID proof (Aadhaar / Voter ID)${panNeeded ? " + PAN or Form 60" : ""}`,
      `3) Printed/xerox QR page (do NOT fold the QR code)`,
      `Important: Do NOT sign at home — sign or place thumbprint only in front of the bank officer.`,
    ].join("\n");
  }

  // Final defense-in-depth scrub so zero raw 8+ digit runs can ever appear
  return redactLongDigitRunsPreserveAmounts(text);
}
