/**
 * Demo "Simulate Village Offline Mode" state.
 * Short-circuits Buddy to localBuddy.ts and TTS to local audio/browser voices
 * without modifying browser network state or wiping user drafts.
 */

const OFFLINE_SIM_KEY = "slip-saathi.simulate-offline";
const listeners = new Set<(enabled: boolean) => void>();
let inMemoryState = false;

export function isSimulatedOffline(): boolean {
  if (typeof window !== "undefined") {
    try {
      const saved = window.localStorage.getItem(OFFLINE_SIM_KEY);
      if (saved !== null) {
        inMemoryState = saved === "1";
      }
    } catch {
      // Fall back to in-memory flag in private/restricted environments
    }
  }
  return inMemoryState;
}

export function setSimulatedOffline(enabled: boolean): void {
  inMemoryState = enabled;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(OFFLINE_SIM_KEY, enabled ? "1" : "0");
    } catch {
      // Ignore storage restrictions
    }
  }
  listeners.forEach((fn) => fn(enabled));
}

export function subscribeSimulatedOffline(listener: (enabled: boolean) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
