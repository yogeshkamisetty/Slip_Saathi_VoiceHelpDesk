/**
 * Lightweight 2-tab live sync via BroadcastChannel("slip-saathi-sync") with
 * safe localStorage `storage` event fallback.
 *
 * PRIVACY: Broadcasts non-PII event signals ONLY (entity type + timestamp).
 */

export type LiveSyncEntity = "permission" | "ticket" | "account";

export interface LiveSyncEvent {
  type: "DATA_CHANGED";
  entity: LiveSyncEntity;
  approved?: boolean;
  at: number;
}

const CHANNEL_NAME = "slip-saathi-sync";
const FALLBACK_KEY = "slip-saathi.sync-ping";

let sharedChannel: BroadcastChannel | null = null;

function getChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === "undefined") return null;
  if (!sharedChannel) {
    try {
      sharedChannel = new BroadcastChannel(CHANNEL_NAME);
    } catch {
      return null;
    }
  }
  return sharedChannel;
}

export function emitLiveSync(entity: LiveSyncEntity, approved?: boolean): void {
  const payload: LiveSyncEvent = {
    type: "DATA_CHANGED",
    entity,
    ...(approved !== undefined ? { approved } : {}),
    at: Date.now(),
  };

  const ch = getChannel();
  if (ch) {
    try {
      ch.postMessage(payload);
    } catch {
      // Ignore closed/blocked channel
    }
  }

  // Fallback signal for environments without BroadcastChannel (triggers `storage` in other tabs)
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(FALLBACK_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage restrictions
    }
  }
}

export function subscribeLiveSync(onEvent: (event: LiveSyncEvent) => void): () => void {
  const ch = typeof BroadcastChannel !== "undefined" ? getChannel() : null;

  const onMessage = (ev: MessageEvent) => {
    const data = ev.data as Partial<LiveSyncEvent> | null;
    if (data && data.type === "DATA_CHANGED" && data.entity && typeof data.at === "number") {
      onEvent(data as LiveSyncEvent);
    }
  };

  const onStorage = (ev: StorageEvent) => {
    if (ev.key !== FALLBACK_KEY || !ev.newValue) return;
    try {
      const data = JSON.parse(ev.newValue) as Partial<LiveSyncEvent>;
      if (data && data.type === "DATA_CHANGED" && data.entity && typeof data.at === "number") {
        onEvent(data as LiveSyncEvent);
      }
    } catch {
      // Ignore malformed storage event
    }
  };

  if (ch) {
    ch.addEventListener("message", onMessage);
  }
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }

  return () => {
    if (ch) {
      ch.removeEventListener("message", onMessage);
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}
