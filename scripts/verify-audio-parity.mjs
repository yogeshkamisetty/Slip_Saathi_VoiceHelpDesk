#!/usr/bin/env node
/**
 * Verifies trilingual audio clip parity (en, hi, te) between seed/strings.json,
 * src/speech/output.ts buildPlaybackPlan rules, and public/audio/<lang>/*.mp3.
 *
 * Note on SOV languages (hi, te): Templates whose {placeholder} appears first
 * produce an empty fixedParts[0] segment ("") and intentionally omit __0.mp3.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const LANGUAGES = ["en", "hi", "te"];
const NON_SPOKEN_EXACT = new Set(["start.welcome", "appName", "tapToBegin", "yes", "no", "stillHere"]);

function isSpokenPromptKey(key) {
  if (NON_SPOKEN_EXACT.has(key)) return false;
  if (key.startsWith("ui.") || key.startsWith("label.")) return false;
  return key.includes(".");
}

function splitTemplateAtPlaceholders(template) {
  const fixedParts = String(template).split(/\{[^}]+\}/);
  const placeholders = Array.from(String(template).matchAll(/\{([^}]+)\}/g), (m) => m[1]);
  return { fixedParts, placeholders };
}

function main() {
  const bundlePath = path.join(ROOT, "seed", "strings.json");
  const bundle = JSON.parse(fs.readFileSync(bundlePath, "utf8"));
  const failures = [];
  const sovEmptyPrefixes = [];

  for (const lang of LANGUAGES) {
    const dir = path.join(ROOT, "public", "audio", lang);
    if (!fs.existsSync(dir)) {
      failures.push(`Missing audio directory: public/audio/${lang}`);
      continue;
    }

    const existing = new Map();
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith(".mp3")) continue;
      existing.set(file, fs.statSync(path.join(dir, file)).size);
    }

    const referenced = new Set();
    const dict = bundle.strings[lang] ?? {};
    for (const [key, template] of Object.entries(dict)) {
      if (!isSpokenPromptKey(key)) continue;
      const { fixedParts } = splitTemplateAtPlaceholders(template);
      fixedParts.forEach((part, index) => {
        const trimmed = part.trim();
        if (!trimmed) {
          if (index === 0) sovEmptyPrefixes.push(`${lang}:${key}`);
          return;
        }
        const filename = `${key}__${index}.mp3`;
        referenced.add(filename);
        const size = existing.get(filename);
        if (size === undefined) {
          failures.push(`MISSING ${lang}/${filename} (segment: "${trimmed}")`);
        } else if (size === 0) {
          failures.push(`EMPTY   ${lang}/${filename} (0 bytes)`);
        }
      });
    }

    for (let d = 0; d <= 9; d += 1) {
      const filename = `digit_${d}.mp3`;
      referenced.add(filename);
      const size = existing.get(filename);
      if (size === undefined) failures.push(`MISSING ${lang}/${filename}`);
      else if (size === 0) failures.push(`EMPTY   ${lang}/${filename}`);
    }

    const extras = [...existing.keys()].filter((f) => !referenced.has(f)).sort();
    for (const extra of extras) {
      failures.push(`ORPHAN  ${lang}/${extra} (not referenced by any template in seed/strings.json)`);
    }

    console.log(
      `[verify-audio] ${lang}: ${referenced.size} expected clips verified (${existing.size} .mp3 files on disk)`,
    );
  }

  if (sovEmptyPrefixes.length > 0) {
    console.log(
      `[verify-audio] Intentional empty leading segments (placeholder-first SOV order, no __0.mp3 needed): ${sovEmptyPrefixes.join(", ")}`,
    );
  }

  if (failures.length > 0) {
    console.error("\n[verify-audio] FAILED:");
    for (const f of failures) console.error(` - ${f}`);
    process.exit(1);
  }
  console.log("[verify-audio] PASS — zero missing, empty, or orphaned audio clips across en, hi, te.");
}

main();
