import { describe, expect, it } from "vitest";
import parserCases from "../../seed/parser_cases.json";
import { LAB_TARGET_PHRASES, runLabParser } from "../pages/VoiceLab";
import type { Lang } from "../types";
import {
  contains2000Note,
  isSensitive,
  normalizeText,
  parseAmount,
  parseCommand,
  parseDigits,
  parseLanguage,
  parseNotes,
  parsePurpose,
  parseYesNo,
} from "./parser";

type ParserFnName =
  | "parseLanguage"
  | "parsePurpose"
  | "parseYesNo"
  | "parseDigits"
  | "parseAmount"
  | "parseNotes"
  | "parseCommand"
  | "isSensitive";

interface SeedCase {
  fn: ParserFnName;
  lang: Lang;
  input: string | string[];
  expected: unknown;
}

const PARSER_MAP: Record<ParserFnName, (input: string | string[], lang: Lang) => unknown> = {
  parseLanguage,
  parsePurpose,
  parseYesNo,
  parseDigits,
  parseAmount,
  parseNotes,
  parseCommand,
  isSensitive,
};

describe("src/logic/parser", () => {
  describe("seed/parser_cases.json suite", () => {
    it("loads a non-empty seed/parser_cases.json list", () => {
      expect(Array.isArray(parserCases)).toBe(true);
      expect(parserCases.length).toBeGreaterThan(0);
    });

    (parserCases as SeedCase[]).forEach((testCase, index) => {
      it(`case #${index + 1}: ${testCase.fn}(${JSON.stringify(testCase.input)}, "${testCase.lang}")`, () => {
        const fn = PARSER_MAP[testCase.fn];
        expect(fn(testCase.input, testCase.lang)).toEqual(testCase.expected);
      });
    });
  });

  it("normalises nukta, chandrabindu, ZWNJ/ZWJ, Indic digits, ₹ and commas identically", () => {
    expect(normalizeText("पाँच\u200D हज़ार ₹१,५०,०००")).toBe("पांच हजार  150000");
    expect(normalizeText("౧౨౩ ௪௫௬")).toBe("123 456");
  });

  it("limits recognizer alternatives to the first 3 entries", () => {
    expect(
      parsePurpose(["unrecognized 1", "unrecognized 2", "unrecognized 3", "deposit"], "en"),
    ).toBeNull();
    expect(parsePurpose(["unrecognized 1", "unrecognized 2", "deposit"], "en")).toBe("deposit");
  });

  it("flags ₹2000 notes for rejection while ignoring them in valid note counts", () => {
    expect(contains2000Note("two 2000 notes", "en")).toBe(true);
    expect(contains2000Note("दो हज़ार के तीन नोट", "hi")).toBe(true);
    expect(parseNotes("two 2000 notes", "en")).toEqual({});
  });

  describe("all 36 /lab target phrases across hi, te, ta, en", () => {
    LAB_TARGET_PHRASES.forEach((target) => {
      it(`${target.id} (${target.lang} ${target.type}): "${target.phrase}"`, () => {
        expect(runLabParser(target.type, [target.phrase], target.lang)).toEqual(target.expected);
      });
    });
  });
});
