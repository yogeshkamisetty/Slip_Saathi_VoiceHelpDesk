#!/usr/bin/env node
/**
 * Laptop CLI tool (not imported by the runtime web app):
 * Generates pre-baked mono 64k MP3 voice clips in public/audio/<lang>/
 * for every spoken prompt fixed segment (<key>__<index>.mp3) and digits 0..9 (digit_<d>.mp3).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

function loadDotEnv(envFilePath) {
  if (!fs.existsSync(envFilePath)) return {};
  const parsed = {};
  const content = fs.readFileSync(envFilePath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line
      .slice(eqIdx + 1)
      .trim()
      .replace(/^['"]|['"]$/g, "");
    parsed[key] = val;
  }
  return parsed;
}

const dotEnv = loadDotEnv(path.join(ROOT_DIR, ".env"));
const apiKey = (process.env.GEMINI_API_KEY ?? dotEnv.GEMINI_API_KEY ?? "").trim();
const GEMINI_TTS_MODEL =
  process.env.GEMINI_TTS_MODEL || dotEnv.GEMINI_TTS_MODEL || "gemini-3.8-flash-tts";
const PAUSE_MS = Number(process.env.TTS_PAUSE_MS || 1200);
const MAX_RETRIES = 4;

if (!apiKey) {
  console.error(
    "Missing GEMINI_API_KEY. Set GEMINI_API_KEY in the environment or .env before running scripts/generate-audio.mjs.",
  );
  process.exit(1);
}

const client = new GoogleGenAI({
  apiKey,
  httpOptions: { apiVersion: "v1beta" },
});

const bundlePath = path.join(ROOT_DIR, "seed", "strings.json");
const bundle = JSON.parse(fs.readFileSync(bundlePath, "utf8"));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isRateLimit(err) {
  const status = err?.status ?? err?.statusCode ?? err?.code;
  if (status === 429 || status === "RESOURCE_EXHAUSTED") return true;
  return /429|rate[_ -]?limit|resource_exhausted|quota|too many requests/i.test(
    String(err?.message ?? ""),
  );
}

async function synthesizeWavWithRetry(text) {
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    try {
      const interaction = await client.interactions.create({
        model: GEMINI_TTS_MODEL,
        input: [
          {
            type: "user_input",
            content: [
              {
                type: "text",
                text,
                annotations: [
                  {
                    type: "speech_metadata",
                    style: "warm, slow, respectful and clear",
                  },
                ],
              },
            ],
          },
        ],
        response_format: { type: "audio" },
        generation_config: { speech_config: [{ voice: "Kore" }] },
      });
      const base64 = interaction?.output_audio?.data;
      if (!base64) {
        throw new Error("Empty audio payload returned from Gemini");
      }
      return Buffer.from(base64, "base64");
    } catch (err) {
      if (attempt < MAX_RETRIES && isRateLimit(err)) {
        const waitMs = Math.pow(2, attempt + 1) * 1500;
        console.warn(`Rate limited; retrying in ${waitMs}ms...`);
        await sleep(waitMs);
        continue;
      }
      throw err;
    }
  }
  throw new Error("Unreachable retry termination");
}

function convertWavToMp3(wavBuffer, mp3Path) {
  const tempWav = path.join(os.tmpdir(), `slip-saathi-${process.pid}-${Date.now()}.wav`);
  fs.writeFileSync(tempWav, wavBuffer);
  try {
    execFileSync("ffmpeg", ["-y", "-i", tempWav, "-ac", "1", "-b:a", "64k", mp3Path], {
      stdio: "ignore",
    });
  } finally {
    if (fs.existsSync(tempWav)) {
      fs.unlinkSync(tempWav);
    }
  }
}

async function main() {
  const languages = ["en", "hi", "te", "ta"];
  const tasks = [];

  for (const lang of languages) {
    const outDir = path.join(ROOT_DIR, "public", "audio", lang);
    fs.mkdirSync(outDir, { recursive: true });

    const dict = bundle.strings[lang] ?? {};
    for (const [key, template] of Object.entries(dict)) {
      if (key.startsWith("ui.") || key.startsWith("label.")) {
        continue;
      }
      const fixedParts = String(template).split(/\{[^}]+\}/);
      fixedParts.forEach((part, index) => {
        const trimmed = part.trim();
        if (!trimmed) return;
        tasks.push({
          lang,
          label: `${lang}/${key}__${index}.mp3`,
          text: trimmed,
          mp3Path: path.join(outDir, `${key}__${index}.mp3`),
        });
      });
    }

    const digits = bundle.digitWords[lang] ?? [];
    digits.forEach((word, digit) => {
      tasks.push({
        lang,
        label: `${lang}/digit_${digit}.mp3`,
        text: word,
        mp3Path: path.join(outDir, `digit_${digit}.mp3`),
      });
    });
  }

  const failures = [];
  let generated = 0;
  let skipped = 0;

  for (const task of tasks) {
    if (fs.existsSync(task.mp3Path)) {
      skipped += 1;
      continue;
    }
    try {
      process.stdout.write(`Generating ${task.label} ... `);
      const wav = await synthesizeWavWithRetry(task.text);
      convertWavToMp3(wav, task.mp3Path);
      generated += 1;
      console.log("OK");
      await sleep(PAUSE_MS);
    } catch (err) {
      console.log("FAILED");
      failures.push({
        file: task.label,
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  console.log(
    `\nDone: ${generated} generated, ${skipped} skipped (already exist), ${failures.length} failed.`,
  );
  if (failures.length > 0) {
    console.error("Failures:");
    for (const f of failures) {
      console.error(` - ${f.file}: ${f.reason}`);
    }
    process.exitCode = 1;
  }
}

main();
