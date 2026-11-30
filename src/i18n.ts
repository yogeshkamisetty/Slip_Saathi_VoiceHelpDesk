import rawBundle from "../seed/strings.json";
import type { Lang, TFn } from "./types";

const STRINGS = rawBundle.strings as Record<Lang, Record<string, string>>;

export const DIGIT_WORDS = rawBundle.digitWords as Record<Lang, string[]>;

export interface PromptSegmentPlan {
  fixedParts: string[];
  placeholders: string[];
}

export function getRawTemplate(lang: Lang, key: string): string | undefined {
  const dict = STRINGS[lang] ?? STRINGS.en;
  return (
    dict[key] ??
    dict[`label.${key}`] ??
    dict[`ui.${key}`] ??
    STRINGS.en[key] ??
    STRINGS.en[`label.${key}`] ??
    STRINGS.en[`ui.${key}`]
  );
}

export function splitTemplateAtPlaceholders(template: string): PromptSegmentPlan {
  const fixedParts = template.split(/\{[^}]+\}/);
  const placeholders = Array.from(template.matchAll(/\{([^}]+)\}/g), (match) => match[1]);
  return { fixedParts, placeholders };
}

export function formatTemplate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return Object.entries(params).reduce(
    (acc, [paramKey, value]) => acc.split(`{${paramKey}}`).join(String(value)),
    template,
  );
}

export function createTranslator(lang: Lang): TFn {
  return (key: string, params?: Record<string, string | number>): string => {
    const template = getRawTemplate(lang, key) ?? key;
    return formatTemplate(template, params);
  };
}
