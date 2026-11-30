import type { TestModeSample } from "../components/TestModePanel";
import type { Lang } from "../types";
import type { MachineState } from "./machine";

export function getStepSamples(state: MachineState): TestModeSample[] {
  const { step, lang } = state;

  if (step === "start" || step === "language") {
    return [
      { label: "हिन्दी", text: "हिन्दी" },
      { label: "తెలుగు", text: "తెలుగు" },
      { label: "English", text: "English" },
    ];
  }

  if (step === "purpose") {
    const byLang: Record<Lang, TestModeSample[]> = {
      en: [
        { label: "Deposit money", text: "I want to deposit money" },
        { label: "Withdraw money", text: "I need to withdraw cash" },
        { label: "Fixed Deposit (FD)", text: "I want a fixed deposit form" },
        { label: "Address change", text: "I need to change address" },
        { label: "Pension help", text: "I need help with pension" },
      ],
      hi: [
        {
          label: "mujhe paise jama karne hain",
          text: "mujhe paise jama karne hain",
        },
        { label: "पैसे निकालने हैं", text: "मुझे पैसे निकालने हैं" },
        { label: "फिक्स्ड डिपॉजिट (FD)", text: "फिक्स्ड डिपॉजिट फॉर्म" },
        { label: "पता बदलना है", text: "पता बदलना है" },
        { label: "पासबुक अपडेट", text: "पासबुक अपडेट करानी है" },
      ],
      te: [
        { label: "డబ్బు జమ చేయాలి", text: "నాకు డబ్బు జమ చేయాలి" },
        { label: "డబ్బు తీసుకోవాలి", text: "డబ్బు తీసుకోవాలి" },
        { label: "ఫిక్స్‌డ్ డిపాజిట్ (FD)", text: "ఫిక్స్డ్ డిపాజిట్ ఫారమ్" },
        { label: "చిరునామా మార్పు", text: "చిరునామా మార్చాలి" },
        { label: "పెన్షన్ సహాయం", text: "పెన్షన్ సహాయం కావాలి" },
      ],
      ta: [
        { label: "பணம் செலுத்தணும்", text: "வங்கியில் பணம் போடணும்" },
        { label: "பணம் எடுக்கணும்", text: "பணம் எடுக்கணும்" },
        { label: "பென்ஷன் உதவி", text: "பென்ஷன் உதவி வேண்டும்" },
      ],
    };
    return byLang[lang];
  }

  if (step === "helpProblem") {
    const byLang: Record<Lang, TestModeSample[]> = {
      en: [
        { label: "Passbook printing", text: "Passbook printing is needed" },
        { label: "Pension check", text: "Check this month pension credit" },
      ],
      hi: [
        { label: "पेंशन नहीं आई", text: "इस महीने की पेंशन खाते में नहीं आई" },
        { label: "केवाईसी करानी है", text: "आधार केवाईसी जोड़नी है" },
      ],
      te: [
        { label: "పెన్షన్ రాలేదు", text: "ఈ నెల పెన్షన్ డబ్బు రాలేదు" },
        { label: "పాస్‌బుక్ ఎంట్రీ", text: "పాస్‌బుక్ ప్రింట్ కావాలి" },
      ],
      ta: [
        { label: "பென்ஷன் வரவில்லை", text: "இந்த மாத பென்ஷன் வரவில்லை" },
        { label: "பாஸ்புக் பதிவு", text: "பாஸ்புக் பதிவு செய்ய வேண்டும்" },
      ],
    };
    return byLang[lang];
  }

  if (step === "account") {
    const byLang: Record<Lang, TestModeSample[]> = {
      en: [
        { label: "1234 5678", text: "one two three four five six seven eight" },
        { label: "4521", text: "four five two one" },
        { label: 'Undo last ("no")', text: "no" },
        { label: "PIN warning test", text: "my pin is 1234" },
      ],
      hi: [
        { label: "१२३४ ५६७८", text: "एक दो तीन चार पांच छह सात आठ" },
        { label: "४५२१", text: "चार पांच दो एक" },
        { label: 'पिछला हटाएँ ("नहीं")', text: "नहीं" },
      ],
      te: [
        { label: "1234 5678", text: "ఒకటి రెండు మూడు నాలుగు ఐదు ఆరు ఏడు ఎనిమిది" },
        { label: "4521", text: "నాలుగు ఐదు రెండు ఒకటి" },
        { label: 'వద్దని చెప్పు ("కాదు")', text: "కాదు" },
      ],
      ta: [
        { label: "1234 5678", text: "ஒன்று இரண்டு மூன்று நான்கு ஐந்து ஆறு ஏழு எட்டு" },
        { label: "4521", text: "நான்கு ஐந்து இரண்டு ஒன்று" },
        { label: 'நீக்கு ("இல்லை")', text: "இல்லை" },
      ],
    };
    return byLang[lang];
  }

  if (step === "name") {
    if (state.pendingName) {
      return getYesNoSamples(lang);
    }
    return [
      { label: "Savitri Devi", text: "Savitri Devi" },
      { label: "K. Lakshmamma", text: "K. Lakshmamma" },
      { label: "M. Murugan", text: "M. Murugan" },
    ];
  }

  if (step === "amount") {
    if (state.pendingAmount !== null) {
      return getYesNoSamples(lang);
    }
    const byLang: Record<Lang, TestModeSample[]> = {
      en: [
        { label: "₹10,000", text: "ten thousand rupees" },
        { label: "₹12,500", text: "twelve thousand five hundred" },
        { label: "₹2,50,000 (2× confirm)", text: "two and a half lakh" },
      ],
      hi: [
        { label: "dhai hazaar (₹2,500)", text: "dhai hazaar" },
        { label: "सवा दस हज़ार", text: "सवा दस हज़ार" },
        { label: "डेढ़ लाख (₹1,50,000)", text: "डेढ़ लाख रुपये" },
      ],
      te: [
        { label: "రెండున్నర వేలు (₹2,500)", text: "రెండున్నర వేలు" },
        { label: "పది వేల రూపాయలు (₹10,000)", text: "పది వేల రూపాయలు" },
        { label: "ఒక లక్ష యాభై వేలు", text: "ఒక లక్ష యాభై వేలు" },
      ],
      ta: [
        { label: "இரண்டரை ஆயிரம் (₹2,500)", text: "இரண்டரை ஆயிரம் ரூபாய்" },
        { label: "பத்தாயிரம் (₹10,000)", text: "பத்தாயிரம் ரூபாய்" },
        { label: "மூன்று லட்சம் (>2L)", text: "மூன்று லட்சம்" },
      ],
    };
    return byLang[lang];
  }

  if (step === "notes") {
    const byLang: Record<Lang, TestModeSample[]> = {
      en: [
        { label: "twenty 500 notes (₹10,000)", text: "twenty 500 notes" },
        { label: "five 500 notes (₹2,500)", text: "five 500 notes" },
        { label: "two 2000 notes (rejected)", text: "two 2000 notes" },
      ],
      hi: [
        { label: "paanch sau ke paanch (₹2,500)", text: "paanch sau ke paanch" },
        { label: "500 के 20 नोट (₹10,000)", text: "पांच सौ के बीस नोट" },
        { label: "2000 का नोट (अस्वीकृत)", text: "दो हज़ार का एक नोट" },
      ],
      te: [
        {
          label: "ఐదు వందల నోట్లు ఇరవై (₹10,000)",
          text: "ఐదు వందల నోట్లు ఇరవై",
        },
        { label: "ఐదు వందల నోట్లు ఐదు (₹2,500)", text: "ఐదు వందల నోట్లు ఐదు" },
      ],
      ta: [
        {
          label: "ஐந்நூறு நோட்டு இருபது (₹10,000)",
          text: "ஐந்நூறு ரூபாய் நோட்டு இருபது",
        },
        { label: "ஐந்நூறு நோட்டு ஐந்து (₹2,500)", text: "ஐந்நூறு நோட்டு ஐந்து" },
      ],
    };
    return byLang[lang];
  }

  if (step === "fdTenure") {
    const byLang: Record<Lang, TestModeSample[]> = {
      en: [
        { label: "1 Year", text: "1 year" },
        { label: "2 Years", text: "2 years" },
        { label: "5 Years", text: "5 years" },
      ],
      hi: [
        { label: "1 साल", text: "1 साल" },
        { label: "2 साल", text: "2 साल" },
        { label: "5 साल", text: "5 साल" },
      ],
      te: [
        { label: "1 సంవత్సరం", text: "1 సంవత్సరం" },
        { label: "2 సంవత్సరాలు", text: "2 సంవత్సరాలు" },
        { label: "5 సంవత్సరాలు", text: "5 సంవత్సరాలు" },
      ],
      ta: [
        { label: "1 Year", text: "1 year" },
        { label: "3 Years", text: "3 years" },
      ],
    };
    return byLang[lang];
  }

  if (step === "address") {
    if (state.pendingAddress) {
      return getYesNoSamples(lang);
    }
    return [
      { label: "14-2 Gandhi Nagar, Rampur 522001", text: "14-2 Gandhi Nagar, Rampur 522001" },
      { label: "H.No 8-45 Main Road, Vijayawada 520001", text: "H.No 8-45 Main Road, Vijayawada 520001" },
    ];
  }

  if (step === "summary" || step === "helpConfirm" || step === "passbookConfirm") {
    return getYesNoSamples(lang);
  }

  if (step === "changeSelect") {
    return [
      { label: "Account", text: "account" },
      { label: "Name", text: "name" },
      ...(state.flowType !== "address" ? [{ label: "Amount", text: "amount" }] : []),
      ...(state.flowType === "deposit" ? [{ label: "Notes", text: "notes" }] : []),
      ...(state.flowType === "fd" ? [{ label: "FD Period", text: "tenure" }] : []),
      ...(state.flowType === "address" ? [{ label: "Address", text: "address" }] : []),
    ];
  }

  return [{ label: "Start over", text: "restart" }];
}

function getYesNoSamples(lang: Lang): TestModeSample[] {
  const map: Record<Lang, TestModeSample[]> = {
    en: [
      { label: "Yes, correct", text: "yes correct" },
      { label: "No, change it", text: "no change it" },
    ],
    hi: [
      { label: "हाँ, सही है", text: "हाँ सही है" },
      { label: "नहीं, बदलें", text: "नहीं बदलें" },
    ],
    te: [
      { label: "అవును, సరైనది", text: "అవును సరైనది" },
      { label: "కాదు, మార్చండి", text: "కాదు మార్చండి" },
    ],
    ta: [
      { label: "ஆம், சரி", text: "ஆம் சரி" },
      { label: "இல்லை, மாற்று", text: "இல்லை மாற்று" },
    ],
  };
  return map[lang];
}
