/**
 * Client-side MediaRecorder helper for "Auto (AI Mic)" voice capture.
 * - Picks safest supported MIME (`audio/webm;codecs=opus` -> `audio/webm` -> `audio/mp4` -> `audio/ogg`).
 * - Hard 12s max recording duration (+ manual stop/cancel).
 * - Always releases all microphone tracks cleanly on completion, cancel, or unmount.
 * - Never persists raw audio blobs locally.
 */

const MAX_RECORDING_MS = 12_000;
const MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
  "audio/ogg",
];

export interface AiRecordingResult {
  audioBase64: string;
  mimeType: string;
}

export interface ActiveAiRecorder {
  stop(): void;
  cancel(): void;
  result: Promise<AiRecordingResult | null>;
}

export function isMediaRecorderSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof MediaRecorder !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  );
}

export function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return "audio/webm";
  }
  for (const candidate of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(candidate)) return candidate;
    } catch {
      // Ignore
    }
  }
  return "audio/webm";
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      const comma = dataUrl.indexOf(",");
      resolve(comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl);
    };
    reader.onerror = () => reject(new Error("AUDIO_READ_FAILED"));
    reader.readAsDataURL(blob);
  });
}

export async function startAiAudioRecording(
  maxDurationMs: number = MAX_RECORDING_MS,
): Promise<ActiveAiRecorder> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const chosenMime = pickSupportedAudioMime();
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, chosenMime ? { mimeType: chosenMime } : undefined);
  } catch {
    recorder = new MediaRecorder(stream);
  }

  const chunks: BlobPart[] = [];
  let cancelled = false;
  let stopped = false;

  const stopTracks = () => {
    stream.getTracks().forEach((tr) => {
      try {
        tr.stop();
      } catch {
        // Ignore
      }
    });
  };

  let resolveResult!: (value: AiRecordingResult | null) => void;
  const result = new Promise<AiRecordingResult | null>((resolve) => {
    resolveResult = resolve;
  });

  const hardTimer = setTimeout(() => {
    if (!stopped && recorder.state !== "inactive") {
      stopped = true;
      recorder.stop();
    }
  }, maxDurationMs);

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  recorder.onerror = () => {
    clearTimeout(hardTimer);
    stopTracks();
    resolveResult(null);
  };

  recorder.onstop = () => {
    clearTimeout(hardTimer);
    stopTracks();
    if (cancelled || chunks.length === 0) {
      resolveResult(null);
      return;
    }
    const finalMime = (recorder.mimeType || chosenMime || "audio/webm").split(";")[0].trim();
    const blob = new Blob(chunks, { type: finalMime });
    void blobToBase64(blob)
      .then((audioBase64) => resolveResult({ audioBase64, mimeType: finalMime }))
      .catch(() => resolveResult(null));
  };

  recorder.start(250);

  return {
    stop() {
      if (!stopped && recorder.state !== "inactive") {
        stopped = true;
        recorder.stop();
      }
    },
    cancel() {
      cancelled = true;
      clearTimeout(hardTimer);
      if (recorder.state !== "inactive") {
        try {
          recorder.stop();
        } catch {
          stopTracks();
          resolveResult(null);
        }
      } else {
        stopTracks();
        resolveResult(null);
      }
    },
    result,
  };
}
