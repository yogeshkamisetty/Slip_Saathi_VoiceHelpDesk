import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import {
  ApiHttpError,
  createTicket,
  getHealth,
  getMetrics,
  getTickets,
  isPreviewMode,
  postMetrics,
  readPassbook,
  serveTicket,
  speak,
  subscribePreviewMode,
} from "../api";
import type {
  BranchSettings,
  FlowType,
  Lang,
  MicState,
  Notes,
  SlipData,
  TFn,
  Ticket,
} from "../types";
import { maskAccountNumber } from "../utils/format";
import { AccountProgress } from "./AccountProgress";
import { AmountDisplay } from "./AmountDisplay";
import { ChoiceButtons } from "./ChoiceButtons";
import { Icon } from "./Icon";
import { Keypad } from "./Keypad";
import { LanguageScreen } from "./LanguageScreen";
import { NotesEditor } from "./NotesEditor";
import { PassbookCapture } from "./PassbookCapture";
import { SafetyBanner } from "./SafetyBanner";
import { SettingsDialog } from "./SettingsDialog";
import { SlipPrint } from "./SlipPrint";
import { StaffDashboard } from "./StaffDashboard";
import { StaffLogin } from "./StaffLogin";
import { StartScreen } from "./StartScreen";
import { StepLayout } from "./StepLayout";
import { SummaryCard } from "./SummaryCard";
import { TestModePanel } from "./TestModePanel";
import { TokenScreen } from "./TokenScreen";
import { YesNoBar } from "./YesNoBar";

const DemoVideoPlayer = lazy(() =>
  import("../pages/DemoVideoPlayer").then((mod) => ({ default: mod.DemoVideoPlayer })),
);

export type DemoScreenId =
  | "start"
  | "language"
  | "purpose"
  | "account"
  | "passbook"
  | "passbook-busy"
  | "passbook-error"
  | "name"
  | "amount"
  | "notes-match"
  | "notes-mismatch"
  | "summary"
  | "token"
  | "mic-states"
  | "safety-banner"
  | "staff-login"
  | "staff-dashboard"
  | "settings"
  | "print-deposit"
  | "print-withdraw"
  | "promo-video";

const SCREEN_OPTIONS: { id: DemoScreenId; label: string }[] = [
  { id: "start", label: "1. Start" },
  { id: "language", label: "2. Language" },
  { id: "purpose", label: "3. Purpose" },
  { id: "account", label: "4. Account number" },
  { id: "passbook", label: "5a. Passbook camera" },
  { id: "passbook-busy", label: "5b. Passbook (busy)" },
  { id: "passbook-error", label: "5c. Passbook (error)" },
  { id: "name", label: "6. Name confirm" },
  { id: "amount", label: "7. Amount confirm" },
  { id: "notes-match", label: "8a. Notes (matching)" },
  { id: "notes-mismatch", label: "8b. Notes (warning)" },
  { id: "summary", label: "9. Summary card" },
  { id: "token", label: "10. Token screen" },
  { id: "mic-states", label: "11. Mic states + test panel" },
  { id: "safety-banner", label: "12. Safety banner" },
  { id: "staff-login", label: "13a. Staff login" },
  { id: "staff-dashboard", label: "13b. Staff dashboard" },
  { id: "settings", label: "14. Settings dialog" },
  { id: "print-deposit", label: "15a. Printed slip (deposit)" },
  { id: "print-withdraw", label: "15b. Printed slip (withdraw)" },
  { id: "promo-video", label: "16. Product demo video (16:9)" },
];

const MOCK_TRANSLATIONS: Record<Lang, Record<string, string>> = {
  en: {
    appName: "Slip Saathi",
    tapToBegin: "Tap to begin",
    startHint:
      "Touch the button. Slip Saathi will speak clearly and guide you one question at a time.",
    safety: "Never tell anyone your PIN or OTP",
    step: "Step {step} of {total}",
    settings: "Settings",
    back: "Back",
    repeat: "Repeat question",
    callStaff: "Call staff",
    "mic.idle": "Tap the microphone to speak",
    "mic.starting": "Starting microphone…",
    "mic.speaking": "Slip Saathi is speaking — please listen",
    "mic.listening": "Listening… speak now",
    "mic.speechDetected": "Hearing you… keep speaking",
    "mic.processing": "Please wait… checking your answer",
    "mic.error": "Too noisy around the desk. Please try speaking again.",
    purposeQ: "What would you like to do today?",
    choiceDeposit: "Deposit money (put money into bank)",
    choiceWithdraw: "Withdraw money (take money out)",
    choiceOther: "Something else (speak to bank staff)",
    accountQ: "What is your account number?",
    sayNumber: "Say the number",
    showPassbook: "Show passbook",
    useNumberPad: "Use number pad",
    hideNumberPad: "Hide number pad",
    clearDigit: "Delete",
    doneKeypad: "Done",
    passbookQ: "Hold your passbook in front of the camera",
    readingPassbook: "Reading passbook… please hold steady",
    placePassbook: "Place the open passbook page inside this frame",
    passbookError: "Could not read the passbook clearly. Hold it flat in good light or try again.",
    takePhoto: "Take photo",
    useSample: "Use sample passbook",
    cancel: "Cancel",
    nameQ: "Is this your name?",
    amountQ: "Is this the right amount?",
    amountWords150k: "One lakh fifty thousand rupees only",
    notesQ: "How many notes of each value are you depositing?",
    minus: "Remove one note of",
    plus: "Add one note of",
    runningTotal: "Running total",
    matches: "Matches total amount",
    doesNotMatch: "Does not match deposit amount",
    summaryQ: "Please check your slip details",
    deposit: "Cash deposit",
    withdraw: "Cash withdrawal",
    type: "Slip type",
    accountNumber: "Account number",
    name: "Name",
    amount: "Amount",
    notes: "Notes",
    print: "Print",
    change: "Change",
    yes: "Yes, correct",
    no: "No, change it",
    yourToken: "Your token",
    tokenMessage: "Take your printed slip to Counter 2 when your token is called.",
    startAgain: "Start again",
    micStatesQ: "Say your answer or try a sample phrase below",
  },
  hi: {
    appName: "स्लिप साथी",
    tapToBegin: "शुरू करने के लिए दबाएँ",
    startHint: "बटन दबाएँ। स्लिप साथी बोलकर एक-एक कदम में आपकी मदद करेगा।",
    safety: "अपना पिन (PIN) या ओटीपी (OTP) कभी किसी को न बताएँ",
    step: "चरण {step} / {total}",
    settings: "सेटिंग",
    back: "पीछे",
    repeat: "सवाल फिर सुनें",
    callStaff: "कर्मचारी बुलाएँ",
    "mic.idle": "बोलने के लिए माइक बटन दबाएँ",
    "mic.speaking": "स्लिप साथी बोल रहा है — कृपया सुनें",
    "mic.listening": "सुन रहे हैं… अब बोलिए",
    "mic.processing": "कृपया रुकें… जाँच हो रही है",
    "mic.error": "आस-पास शोर है। साफ़ आवाज़ में फिर बोलें।",
    purposeQ: "आज आप क्या करना चाहते हैं?",
    choiceDeposit: "पैसे जमा करें (बैंक में पैसे डालें)",
    choiceWithdraw: "पैसे निकालें (बैंक से पैसे लें)",
    choiceOther: "कुछ और काम (कर्मचारी से बात करें)",
    accountQ: "आपका खाता नंबर क्या है?",
    sayNumber: "नंबर बोलकर बताएँ",
    showPassbook: "पासबुक दिखाएँ",
    useNumberPad: "नंबर पैड खोलें",
    hideNumberPad: "नंबर पैड बंद करें",
    clearDigit: "मिटाएँ",
    doneKeypad: "पूरा हुआ",
    passbookQ: "अपनी पासबुक कैमरे के सामने रखें",
    readingPassbook: "पासबुक पढ़ी जा रही है… सीधा पकड़ें",
    placePassbook: "खुली पासबुक को चौकोर घेरे के अंदर रखें",
    passbookError: "पासबुक साफ़ नहीं दिखी। कृपया अच्छी रोशनी में फिर कोशिश करें।",
    takePhoto: "फोटो लें",
    useSample: "नमूना पासबुक चुनें",
    cancel: "रद्द करें",
    nameQ: "क्या यह आपका नाम है?",
    amountQ: "क्या यह राशि सही है?",
    amountWords150k: "एक लाख पचास हज़ार रुपये मात्र",
    notesQ: "आप कौन-कौन से नोट जमा कर रहे हैं?",
    minus: "एक नोट घटाएँ",
    plus: "एक नोट जोड़ें",
    runningTotal: "कुल जोड़ी गई राशि",
    matches: "राशि बिल्कुल सही है",
    doesNotMatch: "जमा राशि से मेल नहीं खाती",
    summaryQ: "कृपया अपनी पर्ची की जाँच करें",
    deposit: "नकद जमा",
    withdraw: "नकद निकासी",
    type: "पर्ची का प्रकार",
    accountNumber: "खाता संख्या",
    name: "नाम",
    amount: "राशि",
    notes: "नोटों का विवरण",
    print: "पर्ची प्रिंट करें",
    change: "बदलाव करें",
    yes: "हाँ, सही है",
    no: "नहीं, बदलें",
    yourToken: "आपका टोकन नंबर",
    tokenMessage: "अपनी प्रिंट की हुई पर्ची लेकर काउंटर 2 के पास प्रतीक्षा करें।",
    startAgain: "फिर से शुरू करें",
    micStatesQ: "बोलकर उत्तर दें या नीचे दिया गया उदाहरण चुनें",
  },
  te: {
    appName: "స్లిప్ సాథీ",
    tapToBegin: "ప్రారంభించడానికి ఇక్కడ నొక్కండి",
    startHint: "బటన్‌ను తాకండి. స్లిప్ సాథీ ఒక్కో ప్రశ్న అడుగుతూ మీకు సహాయం చేస్తుంది.",
    safety: "మీ పిన్ (PIN) లేదా ఓటీపీ (OTP) ఎవరికీ చెప్పకండి",
    step: "దశ {step} / {total}",
    settings: "సెట్టింగులు",
    back: "వెనుకకు",
    repeat: "ప్రశ్నను మళ్లీ వినండి",
    callStaff: "సిబ్బందిని పిలవండి",
    "mic.idle": "మాట్లాడటానికి మైక్రోఫోన్ బటన్ నొక్కండి",
    "mic.speaking": "స్లిప్ సాథీ మాట్లాడుతోంది — దయచేసి వినండి",
    "mic.listening": "వింటున్నాము… ఇప్పుడు మాట్లాడండి",
    "mic.processing": "దయచేసి వేచి ఉండండి… పరిశీలిస్తున్నాము",
    "mic.error": "చుట్టూ శబ్దం ఎక్కువగా ఉంది. దయచేసి మళ్లీ స్పష్టంగా చెప్పండి.",
    purposeQ: "ఈరోజు మీరు ఏమి చేయాలనుకుంటున్నారు?",
    choiceDeposit: "డబ్బు జమ చేయండి (బ్యాంకులో డబ్బు వేయడం)",
    choiceWithdraw: "డబ్బు తీసుకోండి (బ్యాంకు నుండి డబ్బు తీయడం)",
    choiceOther: "మరేదైనా సహాయం (బ్యాంకు సిబ్బందితో మాట్లాడండి)",
    accountQ: "మీ ఖాతా సంఖ్య ఏమిటి?",
    sayNumber: "సంఖ్యను మాటల్లో చెప్పండి",
    showPassbook: "పాస్‌బుక్ చూపించండి",
    useNumberPad: "నంబర్ ప్యాడ్ వాడండి",
    hideNumberPad: "నంబర్ ప్యాడ్ మూసివేయండి",
    clearDigit: "తొలగించు",
    doneKeypad: "పూర్తయింది",
    passbookQ: "మీ పాస్‌బుక్‌ను కెమెరా ముందు ఉంచండి",
    readingPassbook: "పాస్‌బుక్ చదువుతున్నాము… కదలకుండా పట్టుకోండి",
    placePassbook: "తెరిచిన పాస్‌బుక్ పేజీని ఈ గీతల లోపల ఉంచండి",
    passbookError: "పాస్‌బుక్ స్పష్టంగా కనిపించలేదు. మంచి వెలుతురులో మళ్లీ ప్రయత్నించండి.",
    takePhoto: "ఫోటో తీయండి",
    useSample: "నమూనా పాస్‌బుక్ వాడండి",
    cancel: "రద్దు చేయండి",
    nameQ: "ఇది మీ పేరేనా?",
    amountQ: "ఈ మొత్తం సరైనదేనా?",
    amountWords150k: "ఒక లక్ష యాభై వేల రూపాయలు మాత్రమే",
    notesQ: "మీరు ఏయే నోట్లు ఎన్ని జమ చేస్తున్నారు?",
    minus: "ఒక నోటు తగ్గించండి",
    plus: "ఒక నోటు జోడించండి",
    runningTotal: "ఇప్పటివరకు మొత్తం",
    matches: "మొత్తం సరిగ్గా సరిపోయింది",
    doesNotMatch: "జమ చేసే మొత్తంతో సరిపోలడం లేదు",
    summaryQ: "దయచేసి మీ స్లిప్ వివరాలను సరిచూసుకోండి",
    deposit: "నగదు జమ",
    withdraw: "నగదు ఉపసంహరణ",
    type: "స్లిప్ రకం",
    accountNumber: "ఖాతా సంఖ్య",
    name: "పేరు",
    amount: "మొత్తం",
    notes: "నోట్ల వివరాలు",
    print: "ప్రింట్ చేయండి",
    change: "మార్చండి",
    yes: "అవును, సరైనది",
    no: "కాదు, మార్చాలి",
    yourToken: "మీ టోకెన్ సంఖ్య",
    tokenMessage: "మీ ప్రింట్ చేసిన స్లిప్ తీసుకుని కౌంటర్ 2 వద్ద వేచి ఉండండి.",
    startAgain: "మళ్లీ ప్రారంభించండి",
    micStatesQ: "మీ సమాధానం చెప్పండి లేదా క్రింది నమూనాను ఎంచుకోండి",
  },
  ta: {
    appName: "ஸ்லிப் சாத்தி",
    tapToBegin: "தொடங்க இங்கே தட்டவும்",
    startHint: "பொத்தானைத் தொடவும். ஸ்லிப் சாத்தி ஒவ்வொரு படியாகப் பேசி உங்களுக்கு உதவும்.",
    safety: "உங்கள் பின் (PIN) அல்லது ஓடிபி (OTP) எண்ணை யாரிடமும் சொல்லாதீர்கள்",
    step: "படி {step} / {total}",
    settings: "அமைப்புகள்",
    back: "பின்னால்",
    repeat: "கேள்வியை மீண்டும் கேட்கவும்",
    callStaff: "ஊழியரை அழைக்கவும்",
    "mic.idle": "பேச மைக்ரோஃபோன் பொத்தானைத் தட்டவும்",
    "mic.speaking": "ஸ்லிப் சாத்தி பேசுகிறது — தயவுசெய்து கேளுங்கள்",
    "mic.listening": "கேட்டுக்கொண்டிருக்கிறோம்… இப்போது பேசுங்கள்",
    "mic.processing": "தயவுசெய்து காத்திருக்கவும்… சரிபார்க்கிறோம்",
    "mic.error": "சுற்றிலும் சத்தம் அதிகமாக உள்ளது. மீண்டும் தெளிவாகப் பேசுங்கள்.",
    purposeQ: "இன்று நீங்கள் என்ன செய்ய விரும்புகிறீர்கள்?",
    choiceDeposit: "பணம் செலுத்தவும் (வங்கியில் பணம் போடுதல்)",
    choiceWithdraw: "பணம் எடுக்கவும் (வங்கியிலிருந்து பணம் பெறுதல்)",
    choiceOther: "வேறு உதவி (வங்கி ஊழியரிடம் பேசவும்)",
    accountQ: "உங்கள் கணக்கு எண் என்ன?",
    sayNumber: "எண்ணைச் சொல்லவும்",
    showPassbook: "பாஸ்புக்கைக் காட்டவும்",
    useNumberPad: "எண் பலகையைத் திறக்கவும்",
    hideNumberPad: "எண் பலகையை மூடவும்",
    clearDigit: "அழிக்கவும்",
    doneKeypad: "முடிந்தது",
    passbookQ: "உங்கள் பாஸ்புக்கை கேமரா முன் பிடிக்கவும்",
    readingPassbook: "பாஸ்புக்கைப் படிக்கிறோம்… அசையாமல் பிடிக்கவும்",
    placePassbook: "திறந்த பாஸ்புக் பக்கத்தை இந்தக் கட்டத்திற்குள் வைக்கவும்",
    passbookError: "பாஸ்புக் தெளிவாகத் தெரியவில்லை. நல்ல வெளிச்சத்தில் மீண்டும் முயற்சிக்கவும்.",
    takePhoto: "புகைப்படம் எடுக்கவும்",
    useSample: "மாதிரி பாஸ்புக்கைப் பயன்படுத்தவும்",
    cancel: "ரத்து செய்யவும்",
    nameQ: "இது உங்கள் பெயரா?",
    amountQ: "இந்தத் தொகை சரியானதா?",
    amountWords150k: "ஒரு லட்சத்து ஐம்பதாயிரம் ரூபாய் மட்டும்",
    notesQ: "ஒவ்வொரு மதிப்பிலும் எத்தனை பணத்தாள்கள் செலுத்துகிறீர்கள்?",
    minus: "ஒன்றைக் குறைக்கவும்",
    plus: "ஒன்றைச் சேர்க்கவும்",
    runningTotal: "தற்போதைய மொத்தம்",
    matches: "தொகை சரியாகப் பொருந்துகிறது",
    doesNotMatch: "செலுத்தும் தொகையுடன் பொருந்தவில்லை",
    summaryQ: "உங்கள் சீட்டின் விவரங்களைச் சரிபார்க்கவும்",
    deposit: "ரொக்கம் செலுத்துதல்",
    withdraw: "ரொக்கம் எடுத்தல்",
    type: "சீட்டு வகை",
    accountNumber: "கணக்கு எண்",
    name: "பெயர்",
    amount: "தொகை",
    notes: "பணத்தாள் விவரம்",
    print: "அச்சிடவும்",
    change: "மாற்றவும்",
    yes: "ஆம், சரியாக உள்ளது",
    no: "இல்லை, மாற்ற வேண்டும்",
    yourToken: "உங்கள் டோக்கன் எண்",
    tokenMessage: "அச்சிடப்பட்ட சீட்டை எடுத்துக்கொண்டு கவுண்டர் 2 அருகில் காத்திருக்கவும்.",
    startAgain: "மீண்டும் தொடங்கவும்",
    micStatesQ: "உங்கள் பதிலைச் சொல்லவும் அல்லது கீழுள்ள மாதிரியைத் தேர்ந்தெடுக்கவும்",
  },
};

const MOCK_TRANSCRIPTS: Record<Lang, string> = {
  en: "“One lakh fifty thousand rupees”",
  hi: "“एक लाख पचास हज़ार रुपये”",
  te: "“ఒక లక్ష యాభై వేల రూపాయలు”",
  ta: "“ஒரு லட்சத்து ஐம்பதாயிரம் ரூபாய்”",
};

const INITIAL_TICKETS: Ticket[] = [
  {
    id: "t-1",
    token: "A-007",
    type: "deposit",
    maskedAccount: "XXXX XXXX 4521",
    name: "SAVITRI DEVI",
    amount: 150000,
    lang: "hi",
    createdAt: "10:42 AM",
    status: "waiting",
  },
  {
    id: "t-2",
    token: "W-019",
    type: "withdraw",
    maskedAccount: "XXXX XXXX 8064",
    name: "K. LAKSHMAMMA",
    amount: 4500,
    lang: "te",
    createdAt: "10:38 AM",
    status: "waiting",
  },
  {
    id: "t-3",
    token: "H-004",
    type: "help",
    helpCategory: "pension",
    name: "M. MURUGAN",
    message: "Requested counter staff assistance for pension passbook update",
    lang: "ta",
    createdAt: "10:31 AM",
    status: "waiting",
  },
  {
    id: "t-4",
    token: "A-006",
    type: "deposit",
    maskedAccount: "XXXX XXXX 1190",
    name: "RAMESH KUMAR",
    amount: 2000,
    lang: "en",
    createdAt: "10:20 AM",
    status: "served",
  },
];

function sumNotes(notes: Notes): number {
  return Object.entries(notes).reduce(
    (sum, [denom, count]) => sum + Number(denom) * (count ?? 0),
    0,
  );
}

async function blobToJpegBase64(blob: Blob): Promise<string> {
  const arrayBuffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

export function DemoSwitcher() {
  const [screen, setScreen] = useState<DemoScreenId>("start");
  const [lang, setLang] = useState<Lang>("en");
  const [micState, setMicState] = useState<MicState>("idle");
  const [customTranscript, setCustomTranscript] = useState<string>("");
  const [accountDigits, setAccountDigits] = useState("12345678");
  const [holderName, setHolderName] = useState("SAVITRI DEVI");
  const [activeToken, setActiveToken] = useState("A-007");
  const [passbookErrorText, setPassbookErrorText] = useState<string | undefined>(undefined);
  const [showKeypad, setShowKeypad] = useState(false);
  const [matchingNotes, setMatchingNotes] = useState<Notes>({
    "500": 280,
    "200": 40,
    "100": 20,
  });
  const [mismatchNotes, setMismatchNotes] = useState<Notes>({
    "500": 250,
    "200": 20,
    "100": 10,
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [branchSettings, setBranchSettings] = useState<BranchSettings>({
    bankName: "Grameen Sahakari Bank (Demo)",
    branchName: "Rampur Mandal Branch",
    branchCode: "GSB-0142",
    accountLength: 12,
  });
  const [tickets, setTickets] = useState<Ticket[]>(INITIAL_TICKETS);
  const [staffStats, setStaffStats] = useState({
    slipsToday: 48,
    avgSeconds: 94,
    retries: 7,
    staffCalls: 3,
  });
  const [staffPasscode, setStaffPasscode] = useState("demo123");
  const [loginError, setLoginError] = useState<string | undefined>(undefined);
  const [previewMode, setPreviewMode] = useState<boolean>(isPreviewMode());
  const [cloudVoiceEnabled, setCloudVoiceEnabled] = useState(false);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    const unsubscribe = subscribePreviewMode(setPreviewMode);
    void getHealth().then((health) => {
      setCloudVoiceEnabled(health.features.cloudVoice);
      setPreviewMode(isPreviewMode());
    });
    return unsubscribe;
  }, []);

  const t: TFn = (key, params) => {
    const template = MOCK_TRANSLATIONS[lang][key] ?? MOCK_TRANSLATIONS.en[key] ?? key;
    if (!params) return template;
    return Object.entries(params).reduce(
      (acc, [paramKey, value]) => acc.replace(`{${paramKey}}`, String(value)),
      template,
    );
  };

  const activeTranscript =
    customTranscript || (micState === "listening" ? MOCK_TRANSCRIPTS[lang] : "");
  const activeErrorText = micState === "error" ? t("mic.error") : undefined;

  const cycleMic = () => {
    setMicState((current) => (current === "listening" ? "processing" : "listening"));
  };

  const buildSlipData = (flowType: FlowType): SlipData => ({
    type: flowType,
    bankName: branchSettings.bankName,
    branchName: branchSettings.branchName,
    branchCode: branchSettings.branchCode,
    date: "18/06/2025",
    accountNumber: accountDigits.length >= 9 ? accountDigits : "123456784521",
    name: holderName,
    amount: 150000,
    amountWords: t("amountWords150k"),
    notes: flowType === "deposit" ? matchingNotes : undefined,
    token: activeToken,
    fromPassbook: true,
  });

  const handleRepeatSpeak = async (spokenPrompt: string) => {
    setMicState("speaking");
    if (cloudVoiceEnabled) {
      try {
        const wavBlob = await speak(spokenPrompt.slice(0, 200), lang);
        const audioUrl = URL.createObjectURL(wavBlob);
        const audio = new Audio(audioUrl);
        audio.onended = () => {
          URL.revokeObjectURL(audioUrl);
          setMicState("idle");
        };
        audio.onerror = () => {
          URL.revokeObjectURL(audioUrl);
          setMicState("idle");
        };
        await audio.play();
        return;
      } catch {
        // Fall back to Web Speech synthesis
      }
    }
    if ("speechSynthesis" in window) {
      const utterance = new SpeechSynthesisUtterance(spokenPrompt);
      utterance.lang =
        lang === "hi" ? "hi-IN" : lang === "te" ? "te-IN" : lang === "ta" ? "ta-IN" : "en-IN";
      utterance.rate = 0.88;
      utterance.onend = () => setMicState("idle");
      utterance.onerror = () => setMicState("idle");
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utterance);
    }
  };

  const handleCallStaff = async () => {
    try {
      const created = await createTicket({
        branchCode: branchSettings.branchCode,
        type: "help",
        helpCategory: "assistance",
        message: "Customer requested counter assistance from kiosk",
        lang,
      });
      setActiveToken(created.token);
      await postMetrics({
        event: "staff_called",
        lang,
        mode: "voice",
        seconds: 30,
        retries: 0,
        usedPassbook: false,
      });
    } catch {
      // Keep existing token fallback
    }
    setScreen("token");
  };

  const handlePrintSlip = async () => {
    const slip = buildSlipData("deposit");
    try {
      const created = await createTicket({
        branchCode: branchSettings.branchCode,
        type: slip.type,
        maskedAccount: maskAccountNumber(slip.accountNumber),
        name: slip.name,
        amount: slip.amount,
        lang,
      });
      setActiveToken(created.token);
      await postMetrics({
        event: "completed",
        lang,
        mode: "voice",
        seconds: 75,
        retries: 0,
        usedPassbook: Boolean(slip.fromPassbook),
      });
    } catch {
      // Proceed to token display
    }
    setScreen("token");
  };

  const refreshStaffDesk = async (passcodeToUse: string) => {
    const [ticketsResponse, metricsResponse] = await Promise.all([
      getTickets(branchSettings.branchCode, passcodeToUse),
      getMetrics(passcodeToUse),
    ]);
    setTickets(ticketsResponse.tickets);
    setStaffStats({
      slipsToday: metricsResponse.slipsToday,
      avgSeconds: metricsResponse.avgSeconds,
      retries: metricsResponse.retries,
      staffCalls: metricsResponse.staffCalls,
    });
  };

  const commonStepProps = {
    t,
    totalSteps: 7,
    micState,
    transcript: activeTranscript,
    errorText: activeErrorText,
    onMic: cycleMic,
    onCallStaff: () => void handleCallStaff(),
    onOpenSettings: () => setSettingsOpen(true),
  };

  const renderKioskWithBanner = (body: ReactNode) => (
    <main className="flex min-h-screen flex-col bg-[#FFFBF5]">
      <SafetyBanner text={t("safety")} />
      {body}
    </main>
  );

  let screenView: ReactNode;

  switch (screen) {
    case "start":
      screenView = renderKioskWithBanner(
        <StartScreen
          title={t("appName")}
          buttonLabel={t("tapToBegin")}
          helperText={t("startHint")}
          onStart={() => setScreen("language")}
        />,
      );
      break;

    case "language":
      screenView = renderKioskWithBanner(
        <LanguageScreen
          micState={micState}
          transcript={activeTranscript}
          onMic={cycleMic}
          onSelect={(selectedLang) => {
            setLang(selectedLang);
            setScreen("purpose");
          }}
        />,
      );
      break;

    case "purpose":
      screenView = renderKioskWithBanner(
        <StepLayout
          {...commonStepProps}
          step={1}
          icon="purpose"
          question={t("purposeQ")}
          onRepeat={() => void handleRepeatSpeak(t("purposeQ"))}
          onBack={() => setScreen("language")}
        >
          <ChoiceButtons
            options={[
              { id: "deposit", label: t("choiceDeposit"), icon: "deposit" },
              { id: "withdraw", label: t("choiceWithdraw"), icon: "withdraw" },
              { id: "other", label: t("choiceOther"), icon: "other" },
            ]}
            onChoose={(id) => {
              if (id === "other") void handleCallStaff();
              else setScreen("account");
            }}
          />
        </StepLayout>,
      );
      break;

    case "account":
      screenView = renderKioskWithBanner(
        <StepLayout
          {...commonStepProps}
          step={2}
          icon="account"
          question={t("accountQ")}
          onRepeat={() => void handleRepeatSpeak(t("accountQ"))}
          onBack={() => setScreen("purpose")}
        >
          <AccountProgress
            digits={accountDigits}
            expectedLength={branchSettings.accountLength}
            masked={false}
          />

          <div className="mx-auto mt-8 grid max-w-3xl grid-cols-1 gap-4 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => setMicState("listening")}
              className="kiosk-focus-on-primary flex min-h-16 items-center justify-center gap-3 rounded-[20px] border-2 border-[#0B3D91] bg-[#0B3D91] px-5 py-4 text-[20px] font-bold leading-snug text-white hover:bg-[#082f70]"
            >
              <Icon name="mic" size={28} className="shrink-0" />
              <span className="break-words">{t("sayNumber")}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPassbookErrorText(undefined);
                setScreen("passbook");
              }}
              className="kiosk-focus flex min-h-16 items-center justify-center gap-3 rounded-[20px] border-2 border-[#0B3D91] bg-white px-5 py-4 text-[20px] font-bold leading-snug text-[#0B3D91] hover:bg-[#EFF6FF]"
            >
              <Icon name="passbook" size={28} className="shrink-0" />
              <span className="break-words">{t("showPassbook")}</span>
            </button>

            <button
              type="button"
              aria-expanded={showKeypad}
              onClick={() => setShowKeypad((open) => !open)}
              className="kiosk-focus flex min-h-16 items-center justify-center gap-3 rounded-[20px] border-2 border-[#0B3D91] bg-white px-5 py-4 text-[20px] font-bold leading-snug text-[#0B3D91] hover:bg-[#EFF6FF]"
            >
              <Icon name="keypad" size={28} className="shrink-0" />
              <span className="break-words">
                {showKeypad ? t("hideNumberPad") : t("useNumberPad")}
              </span>
            </button>
          </div>

          {showKeypad && (
            <div className="mt-6">
              <Keypad
                deleteLabel={t("clearDigit")}
                doneLabel={t("doneKeypad")}
                onDigit={(digit) =>
                  setAccountDigits((prev) =>
                    branchSettings.accountLength && prev.length >= branchSettings.accountLength
                      ? prev
                      : `${prev}${digit}`,
                  )
                }
                onDelete={() => setAccountDigits((prev) => prev.slice(0, -1))}
                onDone={() => setScreen("name")}
              />
            </div>
          )}
        </StepLayout>,
      );
      break;

    case "passbook":
    case "passbook-busy":
    case "passbook-error":
      screenView = renderKioskWithBanner(
        <StepLayout
          {...commonStepProps}
          step={2}
          icon="passbook"
          question={t("passbookQ")}
          onRepeat={() => void handleRepeatSpeak(t("passbookQ"))}
          onBack={() => setScreen("account")}
        >
          <PassbookCapture
            t={t}
            busy={screen === "passbook-busy"}
            errorText={
              screen === "passbook-error" ? (passbookErrorText ?? t("passbookError")) : undefined
            }
            onCapture={(blob) => {
              setPassbookErrorText(undefined);
              setScreen("passbook-busy");
              void (async () => {
                try {
                  const base64 = await blobToJpegBase64(blob);
                  const result = await readPassbook(base64, "image/jpeg");
                  setAccountDigits(result.accountNumber);
                  if (result.name) setHolderName(result.name.toUpperCase());
                  setScreen("name");
                } catch {
                  setPassbookErrorText(t("passbookError"));
                  setScreen("passbook-error");
                }
              })();
            }}
            onUseSample={() => {
              setAccountDigits("123456784521");
              setHolderName("SAVITRI DEVI");
              setScreen("name");
            }}
            onCancel={() => setScreen("account")}
          />
        </StepLayout>,
      );
      break;

    case "name":
      screenView = renderKioskWithBanner(
        <StepLayout
          {...commonStepProps}
          step={3}
          icon="name"
          question={t("nameQ")}
          onRepeat={() => void handleRepeatSpeak(t("nameQ"))}
          onBack={() => setScreen("account")}
        >
          <div className="mx-auto max-w-3xl rounded-[20px] border-2 border-[#E5E7EB] bg-white px-6 py-8 text-center">
            <p className="break-words text-[44px] font-black uppercase leading-tight tracking-wide text-[#0B3D91] md:text-[64px]">
              {holderName}
            </p>
          </div>
          <div className="mt-8">
            <YesNoBar
              yesLabel={t("yes")}
              noLabel={t("no")}
              onYes={() => setScreen("amount")}
              onNo={() => setMicState("listening")}
            />
          </div>
        </StepLayout>,
      );
      break;

    case "amount":
      screenView = renderKioskWithBanner(
        <StepLayout
          {...commonStepProps}
          step={4}
          icon="amount"
          question={t("amountQ")}
          onRepeat={() => void handleRepeatSpeak(t("amountQ"))}
          onBack={() => setScreen("name")}
        >
          <AmountDisplay amount={150000} words={t("amountWords150k")} />
          <div className="mt-8">
            <YesNoBar
              yesLabel={t("yes")}
              noLabel={t("no")}
              onYes={() => setScreen("notes-match")}
              onNo={() => setMicState("listening")}
            />
          </div>
        </StepLayout>,
      );
      break;

    case "notes-match":
    case "notes-mismatch": {
      const isMatchDemo = screen === "notes-match";
      const activeNotes = isMatchDemo ? matchingNotes : mismatchNotes;
      const updateActiveNotes = isMatchDemo ? setMatchingNotes : setMismatchNotes;
      screenView = renderKioskWithBanner(
        <StepLayout
          {...commonStepProps}
          step={5}
          icon="notes"
          question={t("notesQ")}
          onRepeat={() => void handleRepeatSpeak(t("notesQ"))}
          onBack={() => setScreen("amount")}
        >
          <NotesEditor
            t={t}
            notes={activeNotes}
            onChange={updateActiveNotes}
            total={sumNotes(activeNotes)}
            expected={150000}
          />
        </StepLayout>,
      );
      break;
    }

    case "summary":
      screenView = renderKioskWithBanner(
        <StepLayout
          {...commonStepProps}
          step={6}
          icon="summary"
          question={t("summaryQ")}
          onRepeat={() => void handleRepeatSpeak(t("summaryQ"))}
          onBack={() => setScreen("notes-match")}
        >
          <SummaryCard
            t={t}
            data={buildSlipData("deposit")}
            onPrint={() => void handlePrintSlip()}
            onChange={() => setScreen("amount")}
          />
        </StepLayout>,
      );
      break;

    case "token":
      screenView = renderKioskWithBanner(
        <TokenScreen
          t={t}
          token={activeToken}
          message={t("tokenMessage")}
          onRestart={() => setScreen("start")}
        />,
      );
      break;

    case "mic-states":
      screenView = renderKioskWithBanner(
        <StepLayout
          {...commonStepProps}
          step={3}
          icon="help"
          question={t("micStatesQ")}
          onRepeat={() => void handleRepeatSpeak(t("micStatesQ"))}
          onBack={() => setScreen("start")}
        >
          <div className="mx-auto mb-6 flex max-w-3xl flex-wrap justify-center gap-3">
            {(
              [
                "idle",
                "starting",
                "speaking",
                "listening",
                "speechDetected",
                "processing",
                "error",
              ] as const
            ).map((stateOption) => (
              <button
                key={stateOption}
                type="button"
                onClick={() => setMicState(stateOption)}
                className={`kiosk-focus min-h-16 rounded-[20px] border-2 px-5 py-3 text-[20px] font-bold capitalize ${
                  micState === stateOption
                    ? "border-[#0B3D91] bg-[#0B3D91] text-white"
                    : "border-[#0B3D91] bg-white text-[#0B3D91]"
                }`}
              >
                Mic: {stateOption}
              </button>
            ))}
          </div>

          <TestModePanel
            samples={[
              { label: "Deposit ₹1,50,000", text: "Deposit one lakh fifty thousand" },
              { label: "Account 1234 5678 4521", text: "1234 5678 4521" },
              { label: "Name: Savitri Devi", text: "Savitri Devi" },
            ]}
            onSubmit={(spoken) => {
              setCustomTranscript(`“${spoken}”`);
              setMicState("listening");
            }}
          />
        </StepLayout>,
      );
      break;

    case "safety-banner":
      screenView = (
        <main className="min-h-screen bg-[#FFFBF5]">
          <SafetyBanner text={t("safety")} />
          <div className="mx-auto max-w-3xl px-6 py-16 text-center">
            <h1 className="text-[36px] font-bold leading-snug text-[#111827] md:text-[48px]">
              {t("safety")}
            </h1>
          </div>
        </main>
      );
      break;

    case "staff-login":
      screenView = (
        <StaffLogin
          error={loginError}
          onSubmit={(passcode) => {
            void (async () => {
              try {
                await refreshStaffDesk(passcode);
                setStaffPasscode(passcode);
                setLoginError(undefined);
                setScreen("staff-dashboard");
              } catch (err) {
                if (err instanceof ApiHttpError && err.status === 401) {
                  setLoginError("Incorrect staff passcode. (Default: demo123)");
                } else {
                  setLoginError("Could not reach staff desk service.");
                }
              }
            })();
          }}
        />
      );
      break;

    case "staff-dashboard":
      screenView = (
        <StaffDashboard
          tickets={tickets}
          stats={staffStats}
          onServe={(ticketId) =>
            void (async () => {
              try {
                await serveTicket(ticketId, staffPasscode);
              } catch {
                // Fallback to optimistic state update
              }
              setTickets((prev) =>
                prev.map((ticket) =>
                  ticket.id === ticketId ? { ...ticket, status: "served" } : ticket,
                ),
              );
            })()
          }
        />
      );
      break;

    case "settings":
      screenView = renderKioskWithBanner(
        <StartScreen
          title={t("appName")}
          buttonLabel={t("tapToBegin")}
          helperText={t("startHint")}
          onStart={() => setScreen("language")}
        />,
      );
      break;

    case "print-deposit":
    case "print-withdraw": {
      const printType: FlowType = screen === "print-deposit" ? "deposit" : "withdraw";
      screenView = (
        <main className="min-h-screen bg-[#FFFBF5] px-4 py-8 print:bg-white print:p-0">
          <div className="mx-auto mb-6 flex max-w-[148mm] flex-wrap items-center justify-between gap-3 print:hidden">
            <button
              type="button"
              onClick={() =>
                setScreen(printType === "deposit" ? "print-withdraw" : "print-deposit")
              }
              className="kiosk-focus min-h-16 rounded-[20px] border-2 border-[#0B3D91] bg-white px-5 py-3 text-[20px] font-bold text-[#0B3D91]"
            >
              Switch to {printType === "deposit" ? "Withdrawal" : "Deposit"} Slip
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="kiosk-focus-on-primary flex min-h-16 items-center gap-2 rounded-[20px] border-2 border-[#0B3D91] bg-[#0B3D91] px-6 py-3 text-[20px] font-bold text-white"
            >
              <Icon name="print" size={26} />
              <span>Print A5 slip</span>
            </button>
          </div>
          <SlipPrint data={buildSlipData(printType)} />
        </main>
      );
      break;
    }

    case "promo-video":
      screenView = (
        <Suspense
          fallback={
            <main className="flex min-h-screen items-center justify-center bg-[#111827] text-[24px] font-bold text-white">
              Loading demo player…
            </main>
          }
        >
          <DemoVideoPlayer onExit={() => setScreen("start")} />
        </Suspense>
      );
      break;
  }

  return (
    <>
      {previewMode && (
        <div
          role="status"
          className="fixed bottom-3 left-3 z-50 flex items-center gap-2 rounded-[20px] border-2 border-[#0B3D91] bg-white px-4 py-2 text-[20px] font-bold text-[#0B3D91] shadow-md print:hidden"
        >
          <Icon name="warning" size={22} className="shrink-0" />
          <span>Preview mode: no server</span>
        </div>
      )}

      {screenView}

      {(settingsOpen || screen === "settings") && (
        <SettingsDialog
          value={branchSettings}
          onSave={(updated) => {
            setBranchSettings(updated);
            setSettingsOpen(false);
            if (screen === "settings") {
              setScreen("start");
            }
          }}
          onClose={() => {
            setSettingsOpen(false);
            if (screen === "settings") {
              setScreen("start");
            }
          }}
        />
      )}

      <aside
        aria-label="Development demo switcher"
        className="fixed right-3 bottom-3 z-50 print:hidden"
      >
        <details className="group relative">
          <summary className="kiosk-focus-on-primary flex min-h-16 min-w-[120px] cursor-pointer list-none items-center justify-center gap-2 rounded-[20px] border-[3px] border-[#F59E0B] bg-[#111827] px-5 py-3 text-[20px] font-bold text-white shadow-lg">
            <Icon name="settings" size={24} />
            <span>Demo</span>
          </summary>

          <div className="absolute right-0 bottom-20 grid w-[min(360px,calc(100vw-24px))] gap-4 rounded-[20px] border-2 border-[#111827] bg-white p-5 text-[#111827] shadow-xl">
            <label className="grid gap-1.5 text-[20px] font-bold">
              Screen
              <select
                value={screen}
                onChange={(event) => {
                  setCustomTranscript("");
                  setScreen(event.target.value as DemoScreenId);
                }}
                className="kiosk-focus min-h-16 rounded-[16px] border-2 border-[#0B3D91] bg-white px-3 text-[20px] font-semibold text-[#111827]"
              >
                {SCREEN_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="grid gap-1.5 text-[20px] font-bold">
              Language
              <select
                value={lang}
                onChange={(event) => setLang(event.target.value as Lang)}
                className="kiosk-focus min-h-16 rounded-[16px] border-2 border-[#0B3D91] bg-white px-3 text-[20px] font-semibold text-[#111827]"
              >
                <option value="en">English (en)</option>
                <option value="hi">हिन्दी (hi)</option>
                <option value="te">తెలుగు (te)</option>
                <option value="ta">தமிழ் (ta)</option>
              </select>
            </label>

            <label className="grid gap-1.5 text-[20px] font-bold">
              Mic state
              <select
                value={micState}
                onChange={(event) => setMicState(event.target.value as MicState)}
                className="kiosk-focus min-h-16 rounded-[16px] border-2 border-[#0B3D91] bg-white px-3 text-[20px] font-semibold text-[#111827]"
              >
                <option value="idle">idle</option>
                <option value="starting">starting</option>
                <option value="speaking">speaking</option>
                <option value="listening">listening</option>
                <option value="speechDetected">speechDetected</option>
                <option value="processing">processing</option>
                <option value="error">error</option>
              </select>
            </label>
          </div>
        </details>
      </aside>
    </>
  );
}
