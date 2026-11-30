import rawLexicon from "../../seed/lexicon.json";
import type { Lang, NoteDenomination, Notes } from "../types";

export type RecognizerInput = string | string[];
export type ParsedPurpose = "deposit" | "withdraw" | "fd" | "address" | `help:${string}` | null;
export type ParsedYesNo = "yes" | "no" | null;
export type ParsedCommand = "restart" | "back" | "repeat" | "staff" | null;

const VALID_DENOMINATIONS = new Set<number>([500, 200, 100, 50, 20, 10, 5, 2, 1]);

function convertIndicDigitChar(ch: string): string {
  const code = ch.charCodeAt(0);
  // Devanagari U+0966..U+096F
  if (code >= 0x0966 && code <= 0x096f) {
    return String(code - 0x0966);
  }
  // Telugu U+0C66..U+0C6F
  if (code >= 0x0c66 && code <= 0x0c6f) {
    return String(code - 0x0c66);
  }
  // Tamil U+0BE6..U+0BEF
  if (code >= 0x0be6 && code <= 0x0bef) {
    return String(code - 0x0be6);
  }
  return ch;
}

/**
 * Normalises input AND lexicon entries identically:
 * NFD -> strip U+093C -> NFC -> lowercase -> strip U+200C/U+200D ->
 * U+0901 to U+0902 -> Devanagari/Telugu/Tamil digits to 0-9 ->
 * remove ₹ and commas inside numbers.
 */
export function normalizeText(input: string): string {
  let text = input
    .normalize("NFD")
    .replace(/\u093C/g, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\u200C\u200D]/g, "")
    .replace(/\u0901/g, "\u0902");

  text = text.replace(/[\u0966-\u096F\u0C66-\u0C6F\u0BE6-\u0BEF]/g, (ch) =>
    convertIndicDigitChar(ch),
  );

  text = text.replace(/\u20B9/g, " ").replace(/(\d),(?=\d)/g, "$1");
  return text;
}

export function tokenize(input: string): string[] {
  const normalized = normalizeText(input);
  return normalized
    .split(/[^\p{L}\p{M}\p{N}.]+/u)
    .map((tok) => tok.replace(/^\.+|\.+$/g, ""))
    .filter((tok) => tok.length > 0);
}

function toAlternatives(input: RecognizerInput): string[] {
  const items = Array.isArray(input) ? input : [input];
  return items.slice(0, 3).filter((s): s is string => typeof s === "string");
}

function compilePhraseList(phrases: readonly string[]): string[][] {
  return phrases.map((phrase) => tokenize(phrase)).filter((tokens) => tokens.length > 0);
}

function compileTokenSet(words: readonly string[]): Set<string> {
  const set = new Set<string>();
  for (const word of words) {
    const toks = tokenize(word);
    if (toks.length === 1) {
      set.add(toks[0]);
    }
  }
  return set;
}

function containsPhrase(tokens: string[], phrase: string[]): boolean {
  if (phrase.length === 0 || tokens.length < phrase.length) return false;
  for (let start = 0; start <= tokens.length - phrase.length; start += 1) {
    let allMatch = true;
    for (let offset = 0; offset < phrase.length; offset += 1) {
      if (tokens[start + offset] !== phrase[offset]) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) return true;
  }
  return false;
}

function containsAnyPhrase(tokens: string[], phrases: string[][]): boolean {
  return phrases.some((phrase) => containsPhrase(tokens, phrase));
}

function flattenLangPhrases(
  byLang: Record<Lang, readonly string[]>,
  preferredLang: Lang,
): string[][] {
  const order: Lang[] = Array.from(new Set<Lang>([preferredLang, "en", "hi", "te", "ta"]));
  return order.flatMap((lang) => compilePhraseList(byLang[lang] ?? []));
}

// Pre-normalise the entire lexicon at module load using normalizeText/tokenize
const LANG_PHRASES: Record<Lang, string[][]> = {
  hi: compilePhraseList(rawLexicon.languages.hi),
  te: compilePhraseList(rawLexicon.languages.te),
  ta: compilePhraseList(rawLexicon.languages.ta),
  en: compilePhraseList(rawLexicon.languages.en),
};

const HELP_CATEGORIES = Object.entries(rawLexicon.purpose.help).map(([category, phrases]) => ({
  category,
  phrases: compilePhraseList(phrases),
}));

const SENSITIVE_WORD_SET = compileTokenSet(rawLexicon.sensitive);

const NUMBER_MAPS: Record<Lang, Map<string, number>> = {
  en: new Map(),
  hi: new Map(),
  te: new Map(),
  ta: new Map(),
};

(["en", "hi", "te", "ta"] as const).forEach((lang) => {
  const entries = rawLexicon.numbers[lang] as Record<string, number>;
  for (const [word, value] of Object.entries(entries)) {
    const toks = tokenize(word);
    if (toks.length === 1) {
      NUMBER_MAPS[lang].set(toks[0], value);
    }
  }
});

const TENS_WORD_SET = compileTokenSet(rawLexicon.tensWords);
const HUNDRED_SET = compileTokenSet(rawLexicon.multipliers.hundred);
const THOUSAND_SET = compileTokenSet(rawLexicon.multipliers.thousand);
const LAKH_SET = compileTokenSet(rawLexicon.multipliers.lakh);
const CRORE_SET = compileTokenSet(rawLexicon.multipliers.crore);

const SAWA_PHRASES = compilePhraseList(rawLexicon.fractions.sawa);
const SAADE_PHRASES = compilePhraseList(rawLexicon.fractions.saade);
const PAUNE_PHRASES = compilePhraseList(rawLexicon.fractions.paune);
const POST_HALF_SET = compileTokenSet(rawLexicon.fractions.postHalf);

const DOUBLE_SET = compileTokenSet(rawLexicon.repeats.double);
const TRIPLE_SET = compileTokenSet(rawLexicon.repeats.triple);

const OF_SET = compileTokenSet(rawLexicon.notes.of);
const KE_SET = compileTokenSet(rawLexicon.notes.ke);
const NOTE_WORD_SET = compileTokenSet(rawLexicon.notes.noteWords);

const CURRENCY_SET = compileTokenSet(rawLexicon.currency);
const FILLER_SET = compileTokenSet(rawLexicon.fillers);

function lookupNumberWord(token: string, lang: Lang): number | undefined {
  // Selected language first, then English, then Hindi
  const order: Lang[] = Array.from(new Set<Lang>([lang, "en", "hi"]));
  for (const candidateLang of order) {
    const found = NUMBER_MAPS[candidateLang].get(token);
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}

const TELUGU_THOUSAND_SUFFIXES = ["వేలు", "వేల"] as const;
const TELUGU_HUNDRED_SUFFIXES = ["వందలు", "వందల", "వంద"] as const;
const TAMIL_THOUSAND_SUFFIXES = ["ாயிரத்து", "ாயிரம்"] as const;

/**
 * Splits joined Telugu and Tamil compound number words into canonical number + multiplier tokens:
 * - Telugu: <number> + వేలు/వేల -> x1000 (పన్నెండువేలు = 12000), <number> + వందలు/వందల -> x100,
 *   and multiplier + న్నర (లక్షన్నర = 150000).
 * - Tamil: <stem ending in ு> with ு replaced by ாயிரம் or ாயிரத்து -> x1000 (பன்னிரண்டாயிரம் = 12000).
 */
function expandJoinedNumberTokens(tokens: string[], lang: Lang): string[] {
  const expanded: string[] = [];

  for (const tok of tokens) {
    // Telugu multiplier + న్నర (e.g. లక్షన్నర = 1.5 lakh = 150000)
    if (tok === "లక్షన్నర") {
      expanded.push("1.5", "లక్ష");
      continue;
    }
    if (tok === "వేయిన్నర" || tok === "వెయ్యిన్నర") {
      expanded.push("1.5", "వేలు");
      continue;
    }
    if (tok === "వందన్నర") {
      expanded.push("1.5", "వంద");
      continue;
    }
    if (tok === "కోటిన్నర") {
      expanded.push("1.5", "కోటి");
      continue;
    }

    // Keep exact lexicon entries intact unless they need compound decomposition
    if (lookupNumberWord(tok, lang) !== undefined) {
      expanded.push(tok);
      continue;
    }

    let matchedCompound = false;

    // Telugu: <num> + వేలు/వేల (x1000)
    for (const suffix of TELUGU_THOUSAND_SUFFIXES) {
      if (tok.length > suffix.length && tok.endsWith(suffix)) {
        const stem = tok.slice(0, -suffix.length);
        if (NUMBER_MAPS.te.has(stem) || lookupNumberWord(stem, "te") !== undefined) {
          expanded.push(stem, "వేలు");
          matchedCompound = true;
          break;
        }
      }
    }
    if (matchedCompound) continue;

    // Telugu: <num> + వందలు/వందల/వంద (x100)
    for (const suffix of TELUGU_HUNDRED_SUFFIXES) {
      if (tok.length > suffix.length && tok.endsWith(suffix)) {
        const stem = tok.slice(0, -suffix.length);
        if (NUMBER_MAPS.te.has(stem) || lookupNumberWord(stem, "te") !== undefined) {
          expanded.push(stem, "వందల");
          matchedCompound = true;
          break;
        }
      }
    }
    if (matchedCompound) continue;

    // Telugu: <num> + న్నర (+0.5)
    if (tok.length > 3 && tok.endsWith("న్నర")) {
      const stem = tok.slice(0, -3);
      const val = NUMBER_MAPS.te.get(stem);
      if (val !== undefined) {
        expanded.push(String(val + 0.5));
        continue;
      }
    }

    // Tamil: stem ending in ு (\u0BC1) with ு replaced by ாயிரம் or ாயிரத்து -> x1000
    for (const suffix of TAMIL_THOUSAND_SUFFIXES) {
      if (tok.length > suffix.length && tok.endsWith(suffix)) {
        const stemWithU = `${tok.slice(0, -suffix.length)}\u0BC1`;
        if (NUMBER_MAPS.ta.has(stemWithU) || lookupNumberWord(stemWithU, "ta") !== undefined) {
          expanded.push(stemWithU, "ஆயிரத்து");
          matchedCompound = true;
          break;
        }
      }
    }
    if (matchedCompound) continue;

    expanded.push(tok);
  }

  return expanded;
}

function matchLeadingPhrase(tokens: string[], index: number, phrases: string[][]): number {
  let matchedLen = 0;
  for (const phrase of phrases) {
    if (index + phrase.length > tokens.length) continue;
    let ok = true;
    for (let k = 0; k < phrase.length; k += 1) {
      if (tokens[index + k] !== phrase[k]) {
        ok = false;
        break;
      }
    }
    if (ok && phrase.length > matchedLen) {
      matchedLen = phrase.length;
    }
  }
  return matchedLen;
}

export function parseLanguage(input: RecognizerInput, lang: Lang = "en"): Lang | null {
  const checkOrder: Lang[] = Array.from(new Set<Lang>([lang, "hi", "te", "ta", "en"]));
  for (const alt of toAlternatives(input)) {
    const tokens = tokenize(alt);
    if (tokens.length === 0) continue;
    for (const candidate of ["hi", "te", "ta", "en"] as const) {
      if (containsAnyPhrase(tokens, LANG_PHRASES[candidate])) {
        return candidate;
      }
    }
    for (const candidate of checkOrder) {
      if (containsAnyPhrase(tokens, LANG_PHRASES[candidate])) {
        return candidate;
      }
    }
  }
  return null;
}

export function parsePurpose(input: RecognizerInput, lang: Lang = "en"): ParsedPurpose {
  const fdPhrases = flattenLangPhrases(rawLexicon.purpose.fd, lang);
  const addressPhrases = flattenLangPhrases(rawLexicon.purpose.address, lang);
  const withdrawPhrases = flattenLangPhrases(rawLexicon.purpose.withdraw, lang);
  const depositPhrases = flattenLangPhrases(rawLexicon.purpose.deposit, lang);

  for (const alt of toAlternatives(input)) {
    const tokens = tokenize(alt);
    if (tokens.length === 0) continue;

    // Order required: fd & address before generic deposit, then withdraw, deposit, help
    if (containsAnyPhrase(tokens, fdPhrases)) {
      return "fd";
    }
    if (containsAnyPhrase(tokens, addressPhrases)) {
      return "address";
    }
    if (containsAnyPhrase(tokens, withdrawPhrases)) {
      return "withdraw";
    }
    if (containsAnyPhrase(tokens, depositPhrases)) {
      return "deposit";
    }
    for (const { category, phrases } of HELP_CATEGORIES) {
      if (containsAnyPhrase(tokens, phrases)) {
        return `help:${category}`;
      }
    }
  }
  return null;
}

const FD_TENURE_OPTIONS: { value: string; phrases: string[] }[] = [
  {
    value: "6 Months",
    phrases: ["6 months", "six months", "6 month", "6 महीने", "छह महीने", "6 నెలలు", "ఆరు నెలలు"],
  },
  {
    value: "1 Year",
    phrases: ["1 year", "one year", "12 months", "1 साल", "एक साल", "1 సంవత్సరం", "ఒక సంవత్సరం"],
  },
  {
    value: "2 Years",
    phrases: ["2 years", "two years", "2 year", "2 साल", "दो साल", "2 సంవత్సరాలు", "రెండు సంవత్సరాలు"],
  },
  {
    value: "3 Years",
    phrases: ["3 years", "three years", "3 year", "3 साल", "तीन साल", "3 సంవత్సరాలు", "మూడు సంవత్సరాలు"],
  },
  {
    value: "5 Years",
    phrases: ["5 years", "five years", "5 year", "5 साल", "पांच साल", "5 సంవత్సరాలు", "ఐదు సంవత్సరాలు"],
  },
];

const COMPILED_FD_TENURES = FD_TENURE_OPTIONS.map((opt) => ({
  value: opt.value,
  phrases: compilePhraseList(opt.phrases),
}));

export function parseFdTenure(input: RecognizerInput, _lang: Lang = "en"): string | null {
  for (const alt of toAlternatives(input)) {
    const tokens = tokenize(alt);
    if (tokens.length === 0) continue;
    for (const opt of COMPILED_FD_TENURES) {
      if (containsAnyPhrase(tokens, opt.phrases)) {
        return opt.value;
      }
    }
  }
  return null;
}

export function parseYesNo(input: RecognizerInput, lang: Lang = "en"): ParsedYesNo {
  const noPhrases = flattenLangPhrases(rawLexicon.yesNo.no, lang);
  const yesPhrases = flattenLangPhrases(rawLexicon.yesNo.yes, lang);

  for (const alt of toAlternatives(input)) {
    const tokens = tokenize(alt);
    if (tokens.length === 0) continue;

    // Any "no" word wins over "yes"
    if (containsAnyPhrase(tokens, noPhrases)) {
      return "no";
    }
    if (containsAnyPhrase(tokens, yesPhrases)) {
      return "yes";
    }
  }
  return null;
}

export function parseCommand(input: RecognizerInput, lang: Lang = "en"): ParsedCommand {
  // Order required: restart, back, repeat, staff
  const orderedCommands: { cmd: Exclude<ParsedCommand, null>; phrases: string[][] }[] = [
    {
      cmd: "restart",
      phrases: flattenLangPhrases(rawLexicon.commands.restart, lang),
    },
    {
      cmd: "back",
      phrases: flattenLangPhrases(rawLexicon.commands.back, lang),
    },
    {
      cmd: "repeat",
      phrases: flattenLangPhrases(rawLexicon.commands.repeat, lang),
    },
    {
      cmd: "staff",
      phrases: flattenLangPhrases(rawLexicon.commands.staff, lang),
    },
  ];

  for (const alt of toAlternatives(input)) {
    const tokens = tokenize(alt);
    if (tokens.length === 0) continue;
    for (const { cmd, phrases } of orderedCommands) {
      if (containsAnyPhrase(tokens, phrases)) {
        return cmd;
      }
    }
  }
  return null;
}

export function isSensitive(input: RecognizerInput, _lang: Lang = "en"): boolean {
  // Whole words only across all recognizer alternatives
  for (const alt of toAlternatives(input)) {
    const tokens = tokenize(alt);
    if (tokens.some((tok) => SENSITIVE_WORD_SET.has(tok))) {
      return true;
    }
  }
  return false;
}

function parseDigitsFromSingle(alt: string, lang: Lang): string {
  const rawTokens = tokenize(alt);
  const tokens: string[] = [];
  for (const rawTok of rawTokens) {
    if (lookupNumberWord(rawTok, lang) === undefined) {
      const splitPair = expandJoinedNumberTokens([rawTok], lang);
      if (splitPair.length === 2) {
        const prefixNum =
          lookupNumberWord(splitPair[0], lang) ??
          NUMBER_MAPS.te.get(splitPair[0]) ??
          NUMBER_MAPS.ta.get(splitPair[0]);
        if (prefixNum !== undefined) {
          const mult = THOUSAND_SET.has(splitPair[1])
            ? 1000
            : HUNDRED_SET.has(splitPair[1])
              ? 100
              : LAKH_SET.has(splitPair[1])
                ? 100000
                : 1;
          tokens.push(String(Math.round(prefixNum * mult)));
          continue;
        }
      }
    }
    tokens.push(rawTok);
  }
  let longest = "";
  let current = "";
  let repeatCount = 1;

  const flush = () => {
    if (current.length > longest.length) {
      longest = current;
    }
    current = "";
    repeatCount = 1;
  };

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];

    if (DOUBLE_SET.has(tok)) {
      repeatCount = 2;
      continue;
    }
    if (TRIPLE_SET.has(tok)) {
      repeatCount = 3;
      continue;
    }

    if (/^\d+$/.test(tok)) {
      current += repeatCount > 1 ? tok.repeat(repeatCount) : tok;
      repeatCount = 1;
      continue;
    }

    const numVal = lookupNumberWord(tok, lang);
    if (numVal !== undefined && Number.isInteger(numVal) && numVal >= 0) {
      let joined = numVal;
      if (TENS_WORD_SET.has(tok) && i + 1 < tokens.length) {
        const nextVal = lookupNumberWord(tokens[i + 1], lang);
        if (nextVal !== undefined && Number.isInteger(nextVal) && nextVal >= 1 && nextVal <= 9) {
          joined = numVal + nextVal;
          i += 1;
        }
      }
      current += String(joined).repeat(repeatCount);
      repeatCount = 1;
      continue;
    }

    if (FILLER_SET.has(tok) || CURRENCY_SET.has(tok)) {
      continue;
    }

    flush();
  }

  flush();
  return longest;
}

export function parseDigits(input: RecognizerInput, lang: Lang = "en"): string {
  for (const alt of toAlternatives(input)) {
    const digits = parseDigitsFromSingle(alt, lang);
    if (digits.length > 0) {
      return digits;
    }
  }
  return "";
}

function parseAmountFromSingle(alt: string, lang: Lang): number | null {
  const tokens = expandJoinedNumberTokens(tokenize(alt), lang);
  let largest = 0;
  let total = 0;
  let current = 0;
  let hasValue = false;
  let pendingFraction: number | null = null;

  const flush = () => {
    if (hasValue) {
      const sum = total + current;
      if (sum > largest) {
        largest = sum;
      }
    }
    total = 0;
    current = 0;
    hasValue = false;
    pendingFraction = null;
  };

  for (let i = 0; i < tokens.length; i += 1) {
    const sawaLen = matchLeadingPhrase(tokens, i, SAWA_PHRASES);
    if (sawaLen > 0) {
      pendingFraction = 0.25;
      i += sawaLen - 1;
      continue;
    }
    const saadeLen = matchLeadingPhrase(tokens, i, SAADE_PHRASES);
    if (saadeLen > 0) {
      pendingFraction = 0.5;
      i += saadeLen - 1;
      continue;
    }
    const pauneLen = matchLeadingPhrase(tokens, i, PAUNE_PHRASES);
    if (pauneLen > 0) {
      pendingFraction = -0.25;
      i += pauneLen - 1;
      continue;
    }

    const tok = tokens[i];

    if (POST_HALF_SET.has(tok)) {
      current = current > 0 ? current + 0.5 : 0.5;
      hasValue = true;
      continue;
    }

    if (/^\d+(\.\d+)?$/.test(tok)) {
      let num = parseFloat(tok);
      if (pendingFraction !== null) {
        num += pendingFraction;
        pendingFraction = null;
      }
      current += num;
      hasValue = true;
      continue;
    }

    const wordVal = lookupNumberWord(tok, lang);
    if (wordVal !== undefined) {
      let num = wordVal;
      if (TENS_WORD_SET.has(tok) && i + 1 < tokens.length) {
        const nextVal = lookupNumberWord(tokens[i + 1], lang);
        if (nextVal !== undefined && Number.isInteger(nextVal) && nextVal >= 1 && nextVal <= 9) {
          num = wordVal + nextVal;
          i += 1;
        }
      }
      if (pendingFraction !== null) {
        num += pendingFraction;
        pendingFraction = null;
      }
      current += num;
      hasValue = true;
      continue;
    }

    if (HUNDRED_SET.has(tok)) {
      const base = pendingFraction !== null && current === 0 ? 1 + pendingFraction : current || 1;
      pendingFraction = null;
      current = base * 100;
      hasValue = true;
      continue;
    }

    const bigMultiplier = THOUSAND_SET.has(tok)
      ? 1_000
      : LAKH_SET.has(tok)
        ? 100_000
        : CRORE_SET.has(tok)
          ? 10_000_000
          : null;

    if (bigMultiplier !== null) {
      const base = pendingFraction !== null && current === 0 ? 1 + pendingFraction : current || 1;
      pendingFraction = null;
      total += base * bigMultiplier;
      current = 0;
      hasValue = true;
      continue;
    }

    if (FILLER_SET.has(tok) || CURRENCY_SET.has(tok)) {
      continue;
    }

    flush();
  }

  flush();
  const rounded = Math.round(largest);
  return rounded > 0 ? rounded : null;
}

export function parseAmount(input: RecognizerInput, lang: Lang = "en"): number | null {
  for (const alt of toAlternatives(input)) {
    const amount = parseAmountFromSingle(alt, lang);
    if (amount !== null && amount > 0) {
      return amount;
    }
  }
  return null;
}

type NoteStreamItem =
  | { kind: "num"; value: number }
  | { kind: "of" }
  | { kind: "ke" }
  | { kind: "note" };

function extractNoteStream(tokens: string[], lang: Lang): NoteStreamItem[] {
  const items: NoteStreamItem[] = [];

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];

    if (/^\d+$/.test(tok)) {
      const num = parseInt(tok, 10);
      if (num > 0) {
        items.push({ kind: "num", value: num });
      }
      continue;
    }

    const wordVal = lookupNumberWord(tok, lang);
    if (wordVal !== undefined && Number.isInteger(wordVal) && wordVal > 0) {
      // "paanch sau" -> 500; "do hazaar" -> 2000; never join two separate numbers
      if (wordVal >= 1 && wordVal <= 9 && i + 1 < tokens.length) {
        if (HUNDRED_SET.has(tokens[i + 1])) {
          items.push({ kind: "num", value: wordVal * 100 });
          i += 1;
          continue;
        }
        if (THOUSAND_SET.has(tokens[i + 1])) {
          items.push({ kind: "num", value: wordVal * 1_000 });
          i += 1;
          continue;
        }
      }

      // Compound tens+unit like "twenty five" -> 25 (unless unit modifies hundred/thousand)
      if (TENS_WORD_SET.has(tok) && i + 1 < tokens.length) {
        const nextUnit = lookupNumberWord(tokens[i + 1], lang);
        const afterNext = tokens[i + 2];
        const unitStartsMultiplier =
          afterNext !== undefined && (HUNDRED_SET.has(afterNext) || THOUSAND_SET.has(afterNext));
        if (
          nextUnit !== undefined &&
          Number.isInteger(nextUnit) &&
          nextUnit >= 1 &&
          nextUnit <= 9 &&
          !unitStartsMultiplier
        ) {
          items.push({ kind: "num", value: wordVal + nextUnit });
          i += 1;
          continue;
        }
      }

      items.push({ kind: "num", value: wordVal });
      continue;
    }

    if (HUNDRED_SET.has(tok)) {
      items.push({ kind: "num", value: 100 });
      continue;
    }

    if (THOUSAND_SET.has(tok)) {
      items.push({ kind: "num", value: 1_000 });
      continue;
    }

    if (OF_SET.has(tok)) {
      items.push({ kind: "of" });
      continue;
    }

    if (KE_SET.has(tok)) {
      items.push({ kind: "ke" });
      continue;
    }

    if (NOTE_WORD_SET.has(tok)) {
      items.push({ kind: "note" });
      continue;
    }
  }

  return items;
}

function parseNotesInternal(alt: string, lang: Lang): { notes: Notes; saw2000: boolean } {
  const tokens = expandJoinedNumberTokens(tokenize(alt), lang);
  const stream = extractNoteStream(tokens, lang);
  const numPositions: number[] = [];
  for (let idx = 0; idx < stream.length; idx += 1) {
    if (stream[idx].kind === "num") {
      numPositions.push(idx);
    }
  }

  const notes: Notes = {};
  let saw2000 = false;

  if (numPositions.length === 1) {
    const onlyNum = (stream[numPositions[0]] as { kind: "num"; value: number }).value;
    if (onlyNum === 2000) {
      saw2000 = true;
    } else if (VALID_DENOMINATIONS.has(onlyNum) && stream.some((item) => item.kind === "note")) {
      const key = String(onlyNum) as NoteDenomination;
      notes[key] = (notes[key] ?? 0) + 1;
    }
    return { notes, saw2000 };
  }

  for (let p = 0; p + 1 < numPositions.length; p += 2) {
    const firstPos = numPositions[p];
    const secondPos = numPositions[p + 1];
    const firstVal = (stream[firstPos] as { kind: "num"; value: number }).value;
    const secondVal = (stream[secondPos] as { kind: "num"; value: number }).value;

    const between = stream.slice(firstPos + 1, secondPos);
    const hasOf = between.some((item) => item.kind === "of");
    const hasKeOrNote = between.some((item) => item.kind === "ke" || item.kind === "note");

    let count: number;
    let denom: number;

    if (hasOf) {
      count = firstVal;
      denom = secondVal;
    } else if (hasKeOrNote) {
      denom = firstVal;
      count = secondVal;
    } else {
      // Adjacent ("twenty 500 notes") = count then denomination
      count = firstVal;
      denom = secondVal;
    }

    if (denom === 2000 || (count === 2000 && !VALID_DENOMINATIONS.has(denom))) {
      saw2000 = true;
      continue;
    }

    // If denomination is invalid but the other number is valid, swap
    if (!VALID_DENOMINATIONS.has(denom) && VALID_DENOMINATIONS.has(count)) {
      const tmp = denom;
      denom = count;
      count = tmp;
    }

    if (VALID_DENOMINATIONS.has(denom) && count > 0) {
      const denomKey = String(denom) as NoteDenomination;
      notes[denomKey] = (notes[denomKey] ?? 0) + count;
    }
  }

  return { notes, saw2000 };
}

export function parseNotes(input: RecognizerInput, lang: Lang = "en"): Notes {
  for (const alt of toAlternatives(input)) {
    const { notes } = parseNotesInternal(alt, lang);
    if (Object.keys(notes).length > 0) {
      return notes;
    }
  }
  return {};
}

export function contains2000Note(input: RecognizerInput, lang: Lang = "en"): boolean {
  return toAlternatives(input).some((alt) => parseNotesInternal(alt, lang).saw2000);
}
