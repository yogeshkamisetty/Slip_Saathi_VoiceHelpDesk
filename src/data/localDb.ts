/**
 * Local-first IndexedDB storage engine (`slip-saathi-local-db`) with automatic
 * `localStorage` / in-memory fallback when IndexedDB is blocked or unavailable
 * (e.g. strict private browsing or Node/Vitest unit tests).
 */

export const LOCAL_DB_NAME = "slip-saathi-local-db";
export const LOCAL_DB_VERSION = 1;
const LS_PREFIX = "slip-saathi.db.";
const DRAFT_KEY = "slip-saathi.draft";
const STAFF_SESSION_KEY = "slip-saathi.staff-session";

export const STORE_NAMES = [
  "meta",
  "branches",
  "accounts",
  "staffUsers",
  "forms",
  "permissions",
  "tickets",
  "ledger",
  "fdRecords",
  "otpChallenges",
  "notifications",
  "auditLogs",
  "metrics",
] as const;

export type StoreName = (typeof STORE_NAMES)[number];

const STORE_KEY_PATHS: Record<StoreName, string> = {
  meta: "key",
  branches: "code",
  accounts: "id",
  staffUsers: "id",
  forms: "code",
  permissions: "id",
  tickets: "id",
  ledger: "id",
  fdRecords: "id",
  otpChallenges: "id",
  notifications: "id",
  auditLogs: "id",
  metrics: "dayKey",
};

const memoryFallback = new Map<string, string>();
const nextIdCache = new Map<StoreName, number>();
const resetListeners = new Set<() => void>();
let localDataVersion = 0;

/** Monotonically incremented on every local DB mutation so polling views can skip unchanged reads. */
export function getLocalDataVersion(): number {
  return localDataVersion;
}

export function bumpLocalDataVersion(): void {
  localDataVersion += 1;
}

/** Registers a callback invoked whenever the local DB is cleared or switched to a fresh fallback store. */
export function onLocalDbReset(listener: () => void): () => void {
  resetListeners.add(listener);
  return () => {
    resetListeners.delete(listener);
  };
}

function notifyDbReset(): void {
  nextIdCache.clear();
  localDataVersion += 1;
  resetListeners.forEach((fn) => fn());
}

function syncCachedNextId(store: StoreName, value: unknown): void {
  if (!nextIdCache.has(store)) return;
  const id = (value as { id?: unknown } | null)?.id;
  if (typeof id === "number" && Number.isFinite(id)) {
    const current = nextIdCache.get(store) ?? 1;
    if (id >= current) {
      nextIdCache.set(store, id + 1);
    }
  }
}

function canUseLocalStorage(): boolean {
  try {
    if (typeof window === "undefined" || !window.localStorage) return false;
    const probe = "__ss_probe__";
    window.localStorage.setItem(probe, "1");
    window.localStorage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

function readRawFallback(key: string): string | null {
  if (canUseLocalStorage()) {
    return window.localStorage.getItem(key);
  }
  return memoryFallback.get(key) ?? null;
}

function writeRawFallback(key: string, value: string): void {
  if (canUseLocalStorage()) {
    try {
      window.localStorage.setItem(key, value);
      return;
    } catch {
      // Quota or security restriction -> memory fallback
    }
  }
  memoryFallback.set(key, value);
}

function removeRawFallback(key: string): void {
  if (canUseLocalStorage()) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore
    }
  }
  memoryFallback.delete(key);
}

let dbPromise: Promise<IDBDatabase | null> | null = null;
let forceFallbackMode = false;

function hasIndexedDb(): boolean {
  return !forceFallbackMode && typeof indexedDB !== "undefined" && indexedDB !== null;
}

export function __setUseMemoryFallbackForTests(enabled: boolean): void {
  forceFallbackMode = enabled;
  dbPromise = null;
  notifyDbReset();
}

function openDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(LOCAL_DB_NAME, LOCAL_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const name of STORE_NAMES) {
          if (!db.objectStoreNames.contains(name)) {
            db.createObjectStore(name, { keyPath: STORE_KEY_PATHS[name] });
          }
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

function readFallbackStore<T>(store: StoreName): T[] {
  const raw = readRawFallback(`${LS_PREFIX}${store}`);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeFallbackStore<T>(store: StoreName, items: T[]): void {
  writeRawFallback(`${LS_PREFIX}${store}`, JSON.stringify(items));
}

export async function dbGetAll<T>(store: StoreName): Promise<T[]> {
  const db = await openDb();
  if (!db) return readFallbackStore<T>(store);

  return new Promise<T[]>((resolve) => {
    try {
      const tx = db.transaction(store, "readonly");
      const req = tx.objectStore(store).getAll();
      req.onsuccess = () => resolve((req.result as T[]) ?? []);
      req.onerror = () => resolve(readFallbackStore<T>(store));
    } catch {
      resolve(readFallbackStore<T>(store));
    }
  });
}

export async function dbGet<T>(store: StoreName, key: IDBValidKey): Promise<T | undefined> {
  const db = await openDb();
  if (!db) {
    const keyPath = STORE_KEY_PATHS[store];
    const rows = readFallbackStore<Record<string, unknown>>(store);
    return rows.find((r) => r[keyPath] === key) as T | undefined;
  }

  return new Promise<T | undefined>((resolve) => {
    try {
      const tx = db.transaction(store, "readonly");
      const req = tx.objectStore(store).get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

export async function dbPut<T>(store: StoreName, value: T): Promise<void> {
  syncCachedNextId(store, value);
  const db = await openDb();
  if (!db) {
    const keyPath = STORE_KEY_PATHS[store];
    const rows = readFallbackStore<Record<string, unknown>>(store);
    const id = (value as Record<string, unknown>)[keyPath];
    const idx = rows.findIndex((r) => r[keyPath] === id);
    if (idx >= 0) rows[idx] = value as Record<string, unknown>;
    else rows.push(value as Record<string, unknown>);
    writeFallbackStore(store, rows);
    bumpLocalDataVersion();
    return;
  }

  return new Promise<void>((resolve, reject) => {
    try {
      const tx = db.transaction(store, "readwrite");
      tx.objectStore(store).put(value);
      tx.oncomplete = () => {
        bumpLocalDataVersion();
        resolve();
      };
      tx.onerror = () => reject(tx.error ?? new Error(`IndexedDB write failed for ${store}`));
    } catch (err) {
      reject(err);
    }
  });
}

export async function dbPutMany<T>(store: StoreName, values: T[]): Promise<void> {
  if (values.length === 0) return;
  for (const value of values) {
    syncCachedNextId(store, value);
  }
  const db = await openDb();
  if (!db) {
    const keyPath = STORE_KEY_PATHS[store];
    const rows = readFallbackStore<Record<string, unknown>>(store);
    const indexByKey = new Map<unknown, number>();
    for (let i = 0; i < rows.length; i += 1) {
      indexByKey.set(rows[i][keyPath], i);
    }
    for (const value of values) {
      const row = value as Record<string, unknown>;
      const id = row[keyPath];
      const existingIdx = indexByKey.get(id);
      if (existingIdx !== undefined) {
        rows[existingIdx] = row;
      } else {
        indexByKey.set(id, rows.length);
        rows.push(row);
      }
    }
    writeFallbackStore(store, rows);
    bumpLocalDataVersion();
    return;
  }

  return new Promise<void>((resolve, reject) => {
    try {
      const tx = db.transaction(store, "readwrite");
      const os = tx.objectStore(store);
      for (const value of values) {
        os.put(value);
      }
      tx.oncomplete = () => {
        bumpLocalDataVersion();
        resolve();
      };
      tx.onerror = () => reject(tx.error ?? new Error(`IndexedDB batch write failed for ${store}`));
    } catch (err) {
      reject(err);
    }
  });
}

export async function dbClearAll(): Promise<void> {
  const db = await openDb();
  if (!db) {
    for (const name of STORE_NAMES) {
      removeRawFallback(`${LS_PREFIX}${name}`);
    }
    removeRawFallback(STAFF_SESSION_KEY);
    removeRawFallback(DRAFT_KEY);
    notifyDbReset();
    return;
  }

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([...STORE_NAMES], "readwrite");
      for (const name of STORE_NAMES) {
        tx.objectStore(name).clear();
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  removeRawFallback(STAFF_SESSION_KEY);
  removeRawFallback(DRAFT_KEY);
  notifyDbReset();
}

/**
 * Reserves `count` contiguous numeric IDs using an in-memory per-store counter
 * so writes avoid full-table `dbGetAll()` scans after the first lookup.
 */
export async function dbReserveNumericIds(store: StoreName, count: number = 1): Promise<number> {
  const safeCount = Math.max(1, count);
  let next = nextIdCache.get(store);
  if (next === undefined) {
    const rows = await dbGetAll<{ id?: number }>(store);
    let maxId = 0;
    for (const row of rows) {
      if (typeof row.id === "number" && row.id > maxId) {
        maxId = row.id;
      }
    }
    next = maxId + 1;
  }
  nextIdCache.set(store, next + safeCount);
  return next;
}

export async function dbNextNumericId(store: StoreName): Promise<number> {
  return dbReserveNumericIds(store, 1);
}

export function saveLocalDraft<T>(draft: T): void {
  writeRawFallback(DRAFT_KEY, JSON.stringify(draft));
}

export function loadLocalDraft<T>(): T | null {
  const raw = readRawFallback(DRAFT_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function clearLocalDraft(): void {
  removeRawFallback(DRAFT_KEY);
}

export function saveStaffSessionToken<T>(session: T): void {
  writeRawFallback(STAFF_SESSION_KEY, JSON.stringify(session));
}

export function loadStaffSessionToken<T>(): T | null {
  const raw = readRawFallback(STAFF_SESSION_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function clearStaffSessionToken(): void {
  removeRawFallback(STAFF_SESSION_KEY);
}
