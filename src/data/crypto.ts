/**
 * Browser-native Web Crypto helpers for local sandbox password & OTP hashing.
 * Uses salted SHA-256 with constant-time-style comparison.
 * NOTE: Client-side cryptography is for Local Demo Mode only — not a substitute for server HSM/Argon2.
 */

export function generateRandomHex(bytes: number = 16): string {
  const arr = new Uint8Array(bytes);
  if (typeof globalThis.crypto !== "undefined" && typeof globalThis.crypto.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < arr.length; i += 1) {
      arr[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function generateOtp6Digits(): string {
  const arr = new Uint32Array(1);
  if (typeof globalThis.crypto !== "undefined" && typeof globalThis.crypto.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(arr);
    return String(100000 + (arr[0] % 900000));
  }
  return String(100000 + Math.floor(Math.random() * 900000));
}

export function generateId(prefix: string): string {
  if (typeof globalThis.crypto !== "undefined" && typeof globalThis.crypto.randomUUID === "function") {
    return `${prefix}-${globalThis.crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  }
  return `${prefix}-${generateRandomHex(4).toUpperCase()}`;
}

export async function sha256Hex(salt: string, value: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${value}`);
  if (typeof globalThis.crypto !== "undefined" && globalThis.crypto.subtle) {
    const digest = await globalThis.crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  }
  throw new Error("Web Crypto subtle.digest is unavailable in this environment.");
}

export const AUDIT_GENESIS_HASH = "GENESIS";

export async function computeAuditEntryHash(entry: {
  id: number;
  prevHash: string;
  actorUsername: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId?: string;
  details?: string;
  createdAt: string;
}): Promise<string> {
  const payload = JSON.stringify([
    entry.id,
    entry.prevHash,
    entry.actorUsername,
    entry.actorRole,
    entry.action,
    entry.targetType,
    entry.targetId ?? "",
    entry.details ?? "",
    entry.createdAt,
  ]);
  return sha256Hex("audit-chain-v1", payload);
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function normalizeDigits(raw: string): string {
  return raw.replace(/\D/g, "");
}

export function normalizeMobile(raw: string): string {
  const d = normalizeDigits(raw);
  if (d.length === 12 && d.startsWith("91")) return d.slice(2);
  if (d.length === 11 && d.startsWith("0")) return d.slice(1);
  return d;
}

export function maskAccount(accountNumber: string): string {
  const clean = accountNumber.replace(/\s+/g, "");
  if (!clean) return "";
  if (clean.length <= 4) return clean;
  const masked = `${"X".repeat(clean.length - 4)}${clean.slice(-4)}`;
  const groups: string[] = [];
  for (let i = masked.length; i > 0; i -= 4) {
    groups.unshift(masked.slice(Math.max(0, i - 4), i));
  }
  return groups.join(" ");
}

export function maskMobile(mobile: string): string {
  const d = normalizeMobile(mobile);
  if (d.length < 4) return "XXXXXX";
  return `XXXXXX${d.slice(-4)}`;
}

export function maskHolderName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  return parts
    .map((p) => {
      if (p.length <= 2) return p;
      return `${p[0]}${"*".repeat(Math.min(4, p.length - 2))}${p[p.length - 1]}`;
    })
    .join(" ");
}

export function redactLongDigitRuns(text?: string): string | undefined {
  if (!text) return undefined;
  return text.replace(/\b\d{6,}\b/g, (m) => `XXXX${m.slice(-2)}`);
}
