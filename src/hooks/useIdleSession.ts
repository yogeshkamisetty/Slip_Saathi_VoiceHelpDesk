import { useCallback, useEffect, useRef, useState } from "react";

export interface UseIdleSessionOptions {
  enabled: boolean;
  isPaused: () => boolean;
  warnAfterSeconds?: number;
  clearAfterSeconds?: number;
  onActivity?: () => void;
  onTick: (elapsedSeconds: number) => void;
}

/**
 * Tracks kiosk inactivity with live countdown during warning phase.
 * Pauses timers automatically while speech plays, tab is hidden, or on the start screen.
 */
export function useIdleSession({
  enabled,
  isPaused,
  warnAfterSeconds = 45,
  clearAfterSeconds = 60,
  onActivity,
  onTick,
}: UseIdleSessionOptions) {
  const lastActivityMsRef = useRef<number>(Date.now());
  const isPausedRef = useRef(isPaused);
  const onActivityRef = useRef(onActivity);
  const onTickRef = useRef(onTick);

  isPausedRef.current = isPaused;
  onActivityRef.current = onActivity;
  onTickRef.current = onTick;

  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);

  const resetActivity = useCallback(() => {
    lastActivityMsRef.current = Date.now();
    setRemainingSeconds(null);
  }, []);

  useEffect(() => {
    if (!enabled) {
      setRemainingSeconds(null);
      return undefined;
    }

    const handleUserEvent = () => {
      lastActivityMsRef.current = Date.now();
      setRemainingSeconds((prev) => (prev === null ? prev : null));
      onActivityRef.current?.();
    };

    window.addEventListener("pointerdown", handleUserEvent, { passive: true });
    window.addEventListener("keydown", handleUserEvent, { passive: true });

    const timer = window.setInterval(() => {
      if ((typeof document !== "undefined" && document.hidden) || isPausedRef.current()) {
        lastActivityMsRef.current = Date.now();
        setRemainingSeconds((prev) => (prev === null ? prev : null));
        return;
      }
      const elapsedSeconds = Math.floor((Date.now() - lastActivityMsRef.current) / 1000);
      if (elapsedSeconds >= warnAfterSeconds) {
        setRemainingSeconds(Math.max(0, clearAfterSeconds - elapsedSeconds));
        onTickRef.current(elapsedSeconds);
      } else {
        setRemainingSeconds((prev) => (prev === null ? prev : null));
      }
    }, 1000);

    return () => {
      window.removeEventListener("pointerdown", handleUserEvent);
      window.removeEventListener("keydown", handleUserEvent);
      window.clearInterval(timer);
    };
  }, [clearAfterSeconds, enabled, warnAfterSeconds]);

  return { remainingSeconds, resetActivity };
}
