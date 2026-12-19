import { detectMessageLang } from "../../shared/buddyHandler";
import { parseAmount } from "../logic/parser";
import type {
  BuddyExtractedFields,
  BuddyFormCode,
  BuddyLang,
  BuddyResponsePayload,
} from "./types";
import { scrubBuddyInput } from "./privacyScrubber";

const HIGH_VALUE_THRESHOLD = 50_000;

export const FORM_ACTION_LABELS: Record<BuddyFormCode, string> = {
  deposit: "Start Deposit Slip (Direct)",
  withdraw: "Start Withdrawal Slip (Direct)",
  withdraw_high: "Start High-Value Request (Needs Permission)",
  help: "Get Counter Help Token (Direct)",
  token: "Get Counter Queue Token (Direct)",
  cheque_deposit: "Start Cheque Deposit Slip (Direct)",
  fd: "Start FD Request (Needs Permission)",
  address: "Request Address Update (Needs Permission)",
  new_account: "Open New Account Form (KYC Review)",
  cheque_book: "Request Cheque Book (Needs Permission)",
  nominee: "Request Nominee Update (Needs Permission)",
};

const SAFETY_REPLIES: Record<BuddyLang, string> = {
  en: "Please STOP — never share your ATM PIN, OTP, CVV, MPIN, or password. Slip Saathi never asks for them.",
  hi: "कृपया रुकिए — अपना ATM पिन, ओटीपी, CVV, MPIN या पासवर्ड कभी किसी को न बताएँ।",
  te: "దయచేసి ఆగండి — మీ ATM పిన్, ఓటీపీ, CVV, MPIN లేదా పాస్‌వర్డ్ ఎవరికీ చెప్పకండి.",
};

function extractAmountOffline(text: string, lang: BuddyLang): number | undefined {
  const lakhMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:lakh|lakhs|lac|లక్ష|లక్షలు|लाख)/i);
  if (lakhMatch) {
    const val = Math.round(Number(lakhMatch[1]) * 100_000);
    if (val > 0) return val;
  }
  const kMatch = text.match(/\b(\d+(?:\.\d+)?)\s*(?:k|thousand|వేలు|వేల|velu|hazaar|hazar|हज़ार|हजार)\b/i);
  if (kMatch) {
    const val = Math.round(Number(kMatch[1]) * 1_000);
    if (val > 0) return val;
  }
  const numMatch = text.match(/\b\d{1,3}(?:,\d{2,3})+\b|\b\d{2,7}\b/);
  if (numMatch) {
    const cleaned = Number(numMatch[0].replace(/,/g, ""));
    if (Number.isFinite(cleaned) && cleaned > 0 && cleaned <= 10_000_000) return cleaned;
  }
  const parsed = parseAmount([text], lang);
  if (parsed !== null && parsed > 0) return parsed;
  return undefined;
}

function extractTenureOffline(text: string): string | undefined {
  const lower = text.toLowerCase();
  if (/6\s*(?:month|months|mon|నెల|महीन)/.test(lower)) return "6 Months";
  if (/5\s*(?:year|years|yr|సంవత్సర|साल|वर्ष)/.test(lower)) return "5 Years";
  if (/3\s*(?:year|years|yr|సంవత్సర|साल|वर्ष)/.test(lower)) return "3 Years";
  if (/2\s*(?:year|years|yr|సంవత్సర|साल|वर्ष)/.test(lower)) return "2 Years";
  if (/1\s*(?:year|years|yr|సంవత్సర|साल|वर्ष)/.test(lower)) return "1 Year";
  return undefined;
}

function pick(lang: BuddyLang, en: string, hi: string, te: string): string {
  return lang === "hi" ? hi : lang === "te" ? te : en;
}

function isExplainQuestion(raw: string, lower: string): boolean {
  return (
    raw.includes("?") ||
    /\b(what\s+is|what's|meaning|explain|why|how\s+does|how\s+to|difference|tell\s+me\s+about|rules?|documents?|ante\s+enti|ante\s+emit|enti|ela|enduku|cheppu|kya\s+hai|kaise|kyun|kyu|samjhao|batao)\b/.test(
      lower,
    ) ||
    /(అంటే\s*ఏమిటి|ఏమిటి|ఏంటి|ఎలా|ఎందుకు|వివరించు|అర్థం|చెప్పు|क्या\s*है|मतलब|क्यों|कैसे|समझाओ|बताओ)/.test(
      raw,
    )
  );
}

/**
 * 100% offline rule-based Buddy with script/language auto-detection and
 * EXPLAIN-first priority across English, Telugu/Tenglish, and Hindi/Hinglish.
 */
export function runLocalBuddy(params: {
  text: string;
  lang: BuddyLang;
  currentStep?: string;
  activeForm?: string;
}): BuddyResponsePayload {
  const { currentStep } = params;
  const { sensitive, sanitized } = scrubBuddyInput(params.text);
  const lang = detectMessageLang(sanitized, params.lang);

  if (sensitive) {
    return {
      intent: "SAFETY_ALERT",
      reply: SAFETY_REPLIES[lang],
      replyLang: lang,
      requiresPermission: false,
      safetyAlert: true,
      source: "safety-guard",
    };
  }

  const lower = sanitized.toLowerCase();
  const has = (re: RegExp) => re.test(lower) || re.test(sanitized);
  const explainMode = isExplainQuestion(sanitized, lower);
  const amount = extractAmountOffline(sanitized, lang);
  const tenure = extractTenureOffline(sanitized);
  const extracted: BuddyExtractedFields = {};
  if (amount) extracted.amount = amount;
  if (tenure) extracted.tenure = tenure;

  const isFd = has(
    /\b(fd|fixed\s*deposit|deposit\s*fixed)\b|ఫిక్స్‌?డ్\s*డిపాజిట్|ఎఫ్‌?డి|ఫిక్స్‌?డ్|एफडी|फिक्स्ड\s*डिपॉजिट|फिक्स्ड/,
  );
  const isPan = has(/\b(pan|form\s*60)\b|ప్యాన్|पैन/);
  const isNote2000 = has(/\b2000\b|2,000|రెండు\s*వేల\s*నోట|दो\s*हज़ार\s*का\s*नोट/);
  const isPrintQr = has(/\b(print|xerox|pdf|qr|sign|thumb|signature)\b|ప్రింట్|సంతకం|జెరాక్స్|प्रिंट|हस्ताक्षर/);
  const isPermission = has(
    /\b(permission|approval|manager|tier\s*1|tier\s*2|direct\s+vs)\b|అనుమతి|మేనేజర్|अनुमति|प्रबंधक/,
  );
  const isNewAccount = has(
    /\b(new\s*account|open\s*account|kotha\s*khata|naya\s*khata)\b|కొత్త\s*ఖాతా|नया\s*खाता/,
  );
  const isAddress = has(
    /\b(address|kyc|mobile\s*(?:change|update)|chirunama|pata\s*badal)\b|చిరునామా|పతా|पता|केवाईसी/,
  );
  const isChequeBook = has(/\b(cheque\s*book|check\s*book|chequebook)\b|చెక్\s*బుక్|चेक\s*बुक/);
  const isNominee = has(/\b(nominee|nomination)\b|నామినీ|नॉमिनी/);
  const isChequeDeposit = has(/\b(cheque\s*deposit|check\s*deposit)\b/);
  const isWithdraw = has(
    /\b(withdraw|withdrawal|cash\s*out|take\s*money|nikal|nikalna|nikalwana|draw|teeyali|theeyali|teeskovali)\b|నగదు\s*డ్రా|డ్రా|తీసుకోవాలి|ఉపసంహరణ|निकासी|निकाल|निकलवा/,
  );
  const isDeposit = has(
    /\b(deposit|jama|cash\s*in|put\s*money|pay\s*in|veseyali|veyali)\b|జమ|వేయాలి|డిపాజిట్|जमा/,
  );
  const isTokenHelp = has(
    /\b(token|queue|passbook|help|staff|officer|sahayam|madad)\b|టోకెన్|పాస్‌?బుక్|సహాయం|टोकन|पासबुक|मदद/,
  );
  const isDocuments = has(
    /\b(what\s+to\s+bring|should\s+i\s+bring|carry|documents?|id\s*proof|elderly|senior|checklist|visit\s+bank|take\s+to\s+bank|originals?|em\s+teeskellali|documents\s+em\s+kavali|kya\s+le\s+jana)\b|ఏమేం\s*తీసుకురావాలి|ఏం\s*తీసుకురావాలి|తీసుకురావాలి|తీసుకెళ్ళాలి|డాక్యుమెంట్|గుర్తింపు|వృద్ధు|పత్రాలు|क्या\s*ले\s*जाऊं|दस्तावे[जज़]|कागज़/,
  );

  // ── 1) EXPLAIN / FAQ priority BEFORE form navigation ───────────────────────

  if (explainMode && isFd) {
    return {
      intent: "EXPLAIN",
      replyLang: lang,
      suggestedFormCode: "fd",
      actionLabel: FORM_ACTION_LABELS.fd,
      requiresPermission: true,
      safetyAlert: false,
      quickActions: ["Start FD Request", "What documents?", "Back to forms"],
      reply: pick(
        lang,
        "A Fixed Deposit (FD) lets you lock your money in the bank for a fixed period (like 6 months to 5 years) to earn higher interest than a regular savings account. When you are ready to start one here, Slip Saathi submits a Branch Manager permission request first.",
        "फिक्स्ड डिपॉजिट (FD) में आप अपना पैसा एक तय समय (जैसे 6 महीने से 5 साल) के लिए बैंक में सुरक्षित रखते हैं। इसमें साधारण बचत खाते से ज़्यादा ब्याज मिलता है। यहाँ FD शुरू करने पर स्लिప్ साथी पहले शाखा प्रबंधक की अनुमति का अनुरोध भेजता है।",
        "ఫిక్స్‌డ్ డిపాజిట్ (FD) అంటే మీ డబ్బును ఒక నిర్ణీత కాలానికి (ఉదా: 6 నెలలు లేదా 1–5 సంవత్సరాలు) బ్యాంకులో భద్రంగా దాచిపెట్టడం. సాధారణ సేవింగ్స్ ఖాతా కంటే ఇందులో సాధారణంగా ఎక్కువ వడ్డీ లభిస్తుంది. మీరు FD ప్రారంభించాలనుకుంటే, ముందుగా బ్రాంచ్ మేనేజర్ అనుమతి కోసం రిక్వెస్ట్ పంపాలి.",
      ),
      source: "local-buddy",
    };
  }

  if (isNote2000) {
    return {
      intent: "EXPLAIN",
      replyLang: lang,
      requiresPermission: false,
      safetyAlert: false,
      reply: pick(
        lang,
        "₹2,000 notes are no longer accepted inside Slip Saathi deposit forms. Please enter ₹500, ₹200, ₹100, ₹50, ₹20, or ₹10 notes instead, or ask the bank counter staff.",
        "स्लिప్ साथी जमा फॉर्म में ₹2,000 के नोट स्वीकार नहीं किए जाते। कृपया ₹500, ₹200, ₹100 या छोटे नोट भरें, या बैंक काउंटर पर संपर्क करें।",
        "స్లిప్ సాథీ జమ ఫారమ్‌లో ₹2,000 నోట్లు అనుమతించబడవు. దయచేసి ₹500, ₹200, ₹100 లేదా ఇతర చిన్న నోట్లను నమోదు చేయండి.",
      ),
      source: "local-buddy",
    };
  }

  if (isPan) {
    return {
      intent: "EXPLAIN",
      replyLang: lang,
      requiresPermission: false,
      safetyAlert: false,
      reply: pick(
        lang,
        "For cash deposits of ₹50,000 or more, banks require your PAN card or Form 60 for verification at the counter. Carry the original PAN card with your passbook.",
        "₹50,000 या उससे अधिक नकद जमा करने पर काउंटर सत्यापन के लिए PAN कार्ड या फॉर्म 60 ज़रूरी है। पासबुक के साथ मूल PAN कार्ड रखें।",
        "₹50,000 లేదా ఎక్కువ నగదు జమ చేసేటప్పుడు కౌంటర్ వద్ద PAN కార్డు లేదా ఫారమ్ 60 తప్పనిసరి. పాస్‌బుక్‌తో పాటు ఒరిజినల్ PAN కార్డు తీసుకురండి.",
      ),
      source: "local-buddy",
    };
  }

  if (isPrintQr) {
    return {
      intent: "EXPLAIN",
      replyLang: lang,
      requiresPermission: false,
      safetyAlert: false,
      reply: pick(
        lang,
        "Use QR-Masked mode at xerox shops so your full account number stays hidden — the QR holds only an opaque ticket ID. Do NOT sign at home; sign or place your thumbprint only in front of the bank officer.",
        "ज़ेरॉक्स दुकान पर QR-Masked मोड चुनें ताकि पूरा खाता नंबर छिपा रहे — QR में केवल टोकन ID होती है। घर पर हस्ताक्षर न करें; बैंक अधिकारी के सामने ही हस्ताक्षर या अँगूठा लगाएँ।",
        "జెరాక్స్ షాపులో QR-Masked మోడ్ వాడండి, మీ పూర్తి ఖాతా నంబర్ కనిపించదు — QR లో కేవలం టోకెన్ ID మాత్రమే ఉంటుంది. ఇంట్లో సంతకం చేయకండి — బ్యాంకు అధికారి ముందే సంతకం లేదా వేలిముద్ర వేయండి.",
      ),
      source: "local-buddy",
    };
  }

  if (isDocuments) {
    return {
      intent: "EXPLAIN",
      replyLang: lang,
      requiresPermission: false,
      safetyAlert: false,
      quickActions: ["Deposit Slip", "Withdrawal Slip", "QR Xerox Tips"],
      reply: pick(
        lang,
        "Please bring: 1) Original passbook, 2) Valid ID proof such as Aadhaar (plus PAN or Form 60 for cash ₹50,000 or more), and 3) Your printed/xerox Slip Saathi page without folding the QR code. Do not sign at home — sign or place your thumbprint only in front of the bank officer.",
        "बैंक जाते समय यह साथ रखें: 1) मूल पासबुक, 2) वैध पहचान पत्र जैसे आधार (₹50,000 या अधिक नकद के लिए PAN या फॉर्म 60), और 3) स्लिప్ साथी का प्रिंट/ज़ेरॉक्स पेज (QR कोड न मोड़ें)। घर पर हस्ताक्षर न करें — बैंक अधिकारी के सामने ही हस्ताक्षर या अँगूठा लगाएँ।",
        "బ్యాంకుకు వెళ్ళేటప్పుడు ఇవి తప్పకుండా తీసుకెళ్ళండి: 1) మీ పాస్‌బుక్, 2) ఆధార్ లేదా గుర్తింపు కార్డు (₹50,000 లేదా అంతకంటే ఎక్కువ నగదుకు PAN లేదా Form 60), 3) Slip Saathi ప్రింట్/జెరాక్స్ కాపీ (QR కోడ్ మడవకండి). ఇంట్లో సంతకం చేయవద్దు — బ్యాంక్ ఆఫీసర్ ముందే సంతకం లేదా వేలిముద్ర వేయండి.",
      ),
      source: "local-buddy",
    };
  }

  if (isPermission) {
    return {
      intent: "EXPLAIN",
      replyLang: lang,
      requiresPermission: false,
      safetyAlert: false,
      reply: pick(
        lang,
        "Tier 1 (DIRECT) forms — deposits, withdrawals up to ₹50,000, queue tokens, and draft cheque deposits — can be filled immediately. Tier 2 (APPROVAL_REQUIRED) forms — withdrawals above ₹50,000, FD, address/KYC updates, new accounts, cheque books, and nominee changes — need Branch Manager permission first.",
        "टियर 1 (DIRECT) फॉर्म — जमा, ₹50,000 तक निकासी, टोकन और चेक जमा — तुरंत भरे जा सकते हैं। टियर 2 (APPROVAL_REQUIRED) फॉर्म — ₹50,000+ निकासी, FD, पता/KYC, नया खाता, चेक बुक और नॉमिनी — के लिए पहले प्रबंधक की अनुमति ज़रूरी है।",
        "టైర్ 1 (DIRECT) ఫారమ్‌లు — జమ, ₹50,000 వరకు ఉపసంహరణ, టోకెన్, చెక్ జమ — వెంటనే నింపవచ్చు. టైర్ 2 (APPROVAL_REQUIRED) — ₹50,000 పైగా డ్రా, FD, చిరునామా/KYC, కొత్త ఖాతా, చెక్ బుక్, నామినీ — ముందుగా మేనేజర్ అనుమతి అవసరం.",
      ),
      source: "local-buddy",
    };
  }

  if (explainMode && isDeposit) {
    return {
      intent: "EXPLAIN",
      replyLang: lang,
      suggestedFormCode: "deposit",
      actionLabel: FORM_ACTION_LABELS.deposit,
      requiresPermission: false,
      safetyAlert: false,
      quickActions: ["Start Deposit Slip", "PAN rule?"],
      reply: pick(
        lang,
        "A Cash Deposit Slip lets you put cash into your bank account by listing your account number, name, amount, and note counts. Deposits are DIRECT (no manager permission needed), and deposits of ₹50,000+ show a PAN / Form 60 reminder.",
        "नकद जमा पर्ची से आप अपने खाते में पैसे जमा करते हैं। यह एक सीधी (DIRECT) सेवा है — पूर्व अनुमति नहीं चाहिए। ₹50,000 या अधिक जमा करने पर PAN / फॉर्म 60 की सूचना दिखाई जाती है।",
        "నగదు జమ స్లిప్ ద్వారా మీ ఖాతాలో నగదు జమ చేయవచ్చు. ఇది DIRECT ఫారమ్ — ముందస్తు అనుమతి అవసరం లేదు. ₹50,000 లేదా ఎక్కువ మొత్తానికి PAN / ఫారమ్ 60 సూచన వస్తుంది.",
      ),
      source: "local-buddy",
    };
  }

  if (explainMode && isWithdraw) {
    return {
      intent: "EXPLAIN",
      replyLang: lang,
      suggestedFormCode: amount && amount > HIGH_VALUE_THRESHOLD ? "withdraw_high" : "withdraw",
      actionLabel:
        amount && amount > HIGH_VALUE_THRESHOLD
          ? FORM_ACTION_LABELS.withdraw_high
          : FORM_ACTION_LABELS.withdraw,
      requiresPermission: Boolean(amount && amount > HIGH_VALUE_THRESHOLD),
      safetyAlert: false,
      reply: pick(
        lang,
        "A Cash Withdrawal Slip lets you take money out of your account. Up to ₹50,000 is DIRECT (linked accounts need a demo OTP). Above ₹50,000 requires Branch Manager permission first before filling.",
        "नकद निकासी पर्ची से आप खाते से पैसे निकालते हैं। ₹50,000 तक सीधी सेवा है (जुड़े खातों पर डेमो OTP लगता है)। ₹50,000 से अधिक के लिए पहले प्रबंधक की अनुमति ज़रूरी है।",
        "నగదు ఉపసంహరణ స్లిప్ ద్వారా మీ ఖాతా నుండి డబ్బు తీసుకోవచ్చు. ₹50,000 వరకు DIRECT గా నింపవచ్చు (లింక్ ఖాతాలకు డెమో OTP అవసరం). ₹50,000 పైగా అయితే ముందుగా మేనేజర్ అనుమతి కావాలి.",
      ),
      source: "local-buddy",
    };
  }

  if (explainMode && isAddress) {
    return {
      intent: "EXPLAIN",
      replyLang: lang,
      suggestedFormCode: "address",
      actionLabel: FORM_ACTION_LABELS.address,
      requiresPermission: true,
      safetyAlert: false,
      reply: pick(
        lang,
        "An Address / KYC / Mobile Update keeps your contact details current with the bank. Because it is sensitive, Slip Saathi sends a Branch Manager approval request first before unlocking the form.",
        "पता / KYC / मोबाइल अपडेट आपके संपर्क विवरण सही रखता है। सुरक्षा कारणों से फॉर्म खुलने से पहले प्रबंधक की अनुमति ली जाती है।",
        "చిరునామా / KYC / మొబైల్ మార్పు మీ వివరాలను బ్యాంకులో అప్‌డేట్ చేస్తుంది. భద్రత కోసం ఫారమ్ నింపే ముందు మేనేజర్ అనుమతి అవసరం.",
      ),
      source: "local-buddy",
    };
  }

  if (explainMode && isNewAccount) {
    return {
      intent: "EXPLAIN",
      replyLang: lang,
      suggestedFormCode: "new_account",
      actionLabel: FORM_ACTION_LABELS.new_account,
      requiresPermission: true,
      safetyAlert: false,
      reply: pick(
        lang,
        "Opening a new bank account lets you start a Savings or Jan Dhan account. You fill a KYC application here and the Manager or Sub-Manager verifies your documents before activating the account.",
        "नया खाता खोलने से आप सेविंग्स या जन धन खाता शुरू कर सकते हैं। आवेदन के बाद प्रबंधक आपके दस्तावेज़ जाँचकर खाता सक्रिय करते हैं।",
        "కొత్త ఖాతా ద్వారా సేవింగ్స్ లేదా జన్ ధన్ ఖాతా తెరవవచ్చు. దరఖాస్తు తర్వాత మేనేజర్ మీ పత్రాలను పరిశీలించి ఖాతాను యాక్టివేట్ చేస్తారు.",
      ),
      source: "local-buddy",
    };
  }

  // ── 2) NAVIGATE_FORM action requests ───────────────────────────────────────

  if (isFd) {
    return {
      intent: "NAVIGATE_FORM",
      replyLang: lang,
      suggestedFormCode: "fd",
      actionLabel: FORM_ACTION_LABELS.fd,
      requiresPermission: true,
      safetyAlert: false,
      extracted: Object.keys(extracted).length > 0 ? extracted : undefined,
      quickActions: ["Start FD Request", "What documents?"],
      reply: pick(
        lang,
        `Sure! Starting a Fixed Deposit requires Branch Manager permission first.${amount ? ` Noted ₹${amount.toLocaleString("en-IN")}.` : ""}${tenure ? ` Tenure: ${tenure}.` : ""} Tap below to submit your request.`,
        `जी! फिक्स्ड डिपॉजिट (FD) शुरू करने के लिए पहले प्रबंधक की अनुमति ज़रूरी है।${amount ? ` ₹${amount.toLocaleString("en-IN")} नोट किया है।` : ""} नीचे दबाकर अनुरोध भेजें।`,
        `తప్పకుండా! ఫిక్స్‌డ్ డిపాజిట్ (FD) ప్రారంభించడానికి ముందుగా మేనేజర్ అనుమతి అవసరం.${amount ? ` ₹${amount.toLocaleString("en-IN")} గమనించాను.` : ""} రిక్వెస్ట్ కోసం దిగువన నొక్కండి.`,
      ),
      source: "local-buddy",
    };
  }

  if (isNewAccount) {
    return {
      intent: "NAVIGATE_FORM",
      replyLang: lang,
      suggestedFormCode: "new_account",
      actionLabel: FORM_ACTION_LABELS.new_account,
      requiresPermission: true,
      safetyAlert: false,
      quickActions: ["Open New Account Form"],
      reply: pick(
        lang,
        "Tap below to open the new account KYC application form for Manager / Sub-Manager review.",
        "नए खाते का KYC आवेदन फॉर्म खोलने के लिए नीचे दबाएँ।",
        "కొత్త ఖాతా KYC దరఖాస్తు ఫారమ్ తెరవడానికి దిగువన నొక్కండి.",
      ),
      source: "local-buddy",
    };
  }

  if (isAddress) {
    return {
      intent: "NAVIGATE_FORM",
      replyLang: lang,
      suggestedFormCode: "address",
      actionLabel: FORM_ACTION_LABELS.address,
      requiresPermission: true,
      safetyAlert: false,
      quickActions: ["Request Address Update"],
      reply: pick(
        lang,
        "Address, KYC, and mobile updates require Branch Manager approval first. Tap below to send your request.",
        "पता, KYC या मोबाइल अपडेट के लिए पहले प्रबंधक की अनुमति आवश्यक है।",
        "చిరునామా, KYC లేదా మొబైల్ మార్పులకు ముందుగా మేనేజర్ అనుమతి అవసరం.",
      ),
      source: "local-buddy",
    };
  }

  if (isChequeBook) {
    return {
      intent: "NAVIGATE_FORM",
      replyLang: lang,
      suggestedFormCode: "cheque_book",
      actionLabel: FORM_ACTION_LABELS.cheque_book,
      requiresPermission: true,
      safetyAlert: false,
      quickActions: ["Request Cheque Book"],
      reply: pick(
        lang,
        "A new cheque book requires branch approval first. Tap below to submit your request.",
        "नई चेक बुक के लिए पहले शाखा अनुमति आवश्यक है।",
        "కొత్త చెక్ బుక్ కోసం ముందుగా శాఖ అనుమతి అవసరం.",
      ),
      source: "local-buddy",
    };
  }

  if (isNominee) {
    return {
      intent: "NAVIGATE_FORM",
      replyLang: lang,
      suggestedFormCode: "nominee",
      actionLabel: FORM_ACTION_LABELS.nominee,
      requiresPermission: true,
      safetyAlert: false,
      quickActions: ["Request Nominee Update"],
      reply: pick(
        lang,
        "Nominee updates require branch approval first. Tap below to request permission.",
        "नॉमिनी अपडेट के लिए पहले शाखा अनुमति ज़रूरी है।",
        "నామినీ మార్పులకు ముందుగా శాఖ అనుమతి అవసరం.",
      ),
      source: "local-buddy",
    };
  }

  if (isChequeDeposit) {
    return {
      intent: "NAVIGATE_FORM",
      replyLang: lang,
      suggestedFormCode: "cheque_deposit",
      actionLabel: FORM_ACTION_LABELS.cheque_deposit,
      requiresPermission: false,
      safetyAlert: false,
      quickActions: ["Start Cheque Deposit Slip"],
      reply: pick(
        lang,
        "Cheque deposit is a direct slip — no prior approval needed. Tap below to begin.",
        "चेक जमा एक सीधी पर्ची है — पूर्व अनुमति ज़रूरी नहीं है।",
        "చెక్ జమ నేరుగా చేయవచ్చు — ముందు అనుమతి అవసరం లేదు.",
      ),
      source: "local-buddy",
    };
  }

  if (isWithdraw) {
    const isHigh = Boolean(amount && amount > HIGH_VALUE_THRESHOLD);
    const formCode: BuddyFormCode = isHigh ? "withdraw_high" : "withdraw";
    return {
      intent: "NAVIGATE_FORM",
      replyLang: lang,
      suggestedFormCode: formCode,
      actionLabel: FORM_ACTION_LABELS[formCode],
      requiresPermission: isHigh,
      safetyAlert: false,
      extracted: Object.keys(extracted).length > 0 ? extracted : undefined,
      quickActions: [isHigh ? "Request High-Value Permission" : "Start Withdrawal Slip"],
      reply: isHigh
        ? pick(
            lang,
            `Withdrawals above ₹50,000 (₹${amount!.toLocaleString("en-IN")}) require Bank Manager permission first. Tap below to request approval.`,
            `₹50,000 से अधिक की निकासी (₹${amount!.toLocaleString("en-IN")}) के लिए पहले प्रबंधक की अनुमति ज़रूरी है।`,
            `₹50,000 కంటే ఎక్కువ ఉపసంహరణకు (₹${amount!.toLocaleString("en-IN")}) ముందుగా మేనేజర్ అనుమతి అవసరం.`,
          )
        : pick(
            lang,
            `Cash withdrawal up to ₹50,000 is a direct form${amount ? ` (noted ₹${amount.toLocaleString("en-IN")})` : ""}. Linked accounts still need a demo OTP.`,
            `₹50,000 तक नकद निकासी सीधी सेवा है${amount ? ` (₹${amount.toLocaleString("en-IN")} नोट किया)` : ""}। जुड़े खातों पर डेमो OTP लगेगा।`,
            `₹50,000 వరకు నగదు డ్రా నేరుగా చేయవచ్చు${amount ? ` (₹${amount.toLocaleString("en-IN")} గమనించాను)` : ""}. లింక్ ఖాతాలకు డెమో OTP అవసరం.`,
          ),
      source: "local-buddy",
    };
  }

  if (isDeposit) {
    const panNote =
      amount && amount >= HIGH_VALUE_THRESHOLD
        ? pick(
            lang,
            " Reminder: carry your PAN card or Form 60 for deposits of ₹50,000+.",
            " सूचना: ₹50,000+ जमा पर PAN कार्ड या फॉर्म 60 साथ रखें।",
            " సూచన: ₹50,000+ జమకు PAN కార్డు లేదా ఫారమ్ 60 తీసుకురండి.",
          )
        : "";
    return {
      intent: "NAVIGATE_FORM",
      replyLang: lang,
      suggestedFormCode: "deposit",
      actionLabel: FORM_ACTION_LABELS.deposit,
      requiresPermission: false,
      safetyAlert: false,
      extracted: Object.keys(extracted).length > 0 ? extracted : undefined,
      quickActions: ["Start Deposit Slip"],
      reply:
        pick(
          lang,
          `Cash deposit is a direct slip — no prior approval needed${amount ? ` (noted ₹${amount.toLocaleString("en-IN")})` : ""}.`,
          `नकद जमा एक सीधी पर्ची है${amount ? ` (₹${amount.toLocaleString("en-IN")} नोट किया)` : ""} — पूर्व अनुमति आवश्यक नहीं है।`,
          `నగదు జమ నేరుగా చేయవచ్చు${amount ? ` (₹${amount.toLocaleString("en-IN")} గమనించాను)` : ""} — ముందు అనుమతి అవసరం లేదు.`,
        ) + panNote,
      source: "local-buddy",
    };
  }

  if (isTokenHelp) {
    const formCode: BuddyFormCode = has(/\btoken|queue|టోకెన్|टोकन/) ? "token" : "help";
    return {
      intent: "NAVIGATE_FORM",
      replyLang: lang,
      suggestedFormCode: formCode,
      actionLabel: FORM_ACTION_LABELS[formCode],
      requiresPermission: false,
      safetyAlert: false,
      quickActions: ["Get Queue Token"],
      reply: pick(
        lang,
        "I can issue a direct counter queue token for passbook printing or staff assistance. No approval needed.",
        "मैं पासबुक प्रिंट या कर्मचारी मदद के लिए तुरंत काउंटर टोकन बना सकता हूँ।",
        "పాస్‌బుక్ ప్రింట్ లేదా సిబ్బంది సహాయం కోసం వెంటనే కౌంటర్ టోకెన్ ఇస్తాను.",
      ),
      source: "local-buddy",
    };
  }

  const midFormHint =
    currentStep && currentStep !== "start" && currentStep !== "language" && currentStep !== "purpose"
      ? pick(
          lang,
          " Your current form details are safe and will not be lost.",
          " आपके भरे हुए विवरण सुरक्षित हैं और मिटेंगे नहीं।",
          " మీరు ఇప్పటికే నింపిన వివరాలు సురక్షితంగా ఉంటాయి.",
        )
      : "";

  return {
    intent: "CLARIFY",
    replyLang: lang,
    requiresPermission: false,
    safetyAlert: false,
    quickActions: ["Deposit Slip", "Withdraw", "What is FD?", "Queue Token"],
    reply:
      pick(
        lang,
        "I can explain banking forms or help you deposit cash, withdraw money, book an FD, update your address, or get a queue token. What would you like to do?",
        "मैं बैंक फॉर्म समझा सकता हूँ या पैसे जमा, निकासी, FD, पता अपडेट और टोकन में मदद कर सकता हूँ। आप क्या करना चाहते हैं?",
        "నేను బ్యాంకు ఫారమ్‌ల గురించి వివరించగలను లేదా నగదు జమ, ఉపసంహరణ, FD, చిరునామా మార్పు, టోకెన్ తీసుకోవడంలో సహాయం చేయగలను. మీకు ఏమి కావాలి?",
      ) + midFormHint,
    source: "local-buddy",
  };
}
