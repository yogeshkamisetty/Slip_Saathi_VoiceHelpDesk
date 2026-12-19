import { describe, expect, it, vi } from "vitest";
import {
  createBrowserSpeechEngine,
  resolveSpeechInputLocale,
  SpeechInputFailure,
  type BrowserSpeechRecognitionInstance,
  type ListenState,
} from "./input";
import {
  buildPlaybackPlan,
  createVoiceOutput,
  listAvailableVoiceLanguages,
  splitIntoSentences,
} from "./output";

class FakeRecognition implements BrowserSpeechRecognitionInstance {
  static instances: FakeRecognition[] = [];
  static activeCount = 0;
  static maxConcurrentActive = 0;

  lang = "";
  continuous = true;
  interimResults = false;
  maxAlternatives = 1;
  onaudiostart: (() => void) | null = null;
  onstart: (() => void) | null = null;
  onspeechstart: (() => void) | null = null;
  onresult: BrowserSpeechRecognitionInstance["onresult"] = null;
  onerror: BrowserSpeechRecognitionInstance["onerror"] = null;
  onend: (() => void) | null = null;
  processLocally?: boolean;

  started = false;
  aborted = false;
  autoFinishOnAbort = true;

  constructor() {
    FakeRecognition.instances.push(this);
  }

  start(): void {
    if (FakeRecognition.activeCount > 0) {
      throw new Error("InvalidStateError: recognition already active");
    }
    this.started = true;
    FakeRecognition.activeCount += 1;
    if (FakeRecognition.activeCount > FakeRecognition.maxConcurrentActive) {
      FakeRecognition.maxConcurrentActive = FakeRecognition.activeCount;
    }
  }

  stop(): void {
    this.finish();
  }

  abort(): void {
    this.aborted = true;
    if (this.autoFinishOnAbort) {
      this.onerror?.({ error: "aborted" });
      this.finish();
    }
  }

  finish(): void {
    if (this.started) {
      this.started = false;
      FakeRecognition.activeCount = Math.max(0, FakeRecognition.activeCount - 1);
    }
    this.onend?.();
  }

  static reset(): void {
    FakeRecognition.instances = [];
    FakeRecognition.activeCount = 0;
    FakeRecognition.maxConcurrentActive = 0;
  }
}

describe("V1 listening engine (src/speech/input)", () => {
  it("always uses en-IN for language and name turns, and selected locale otherwise", () => {
    expect(resolveSpeechInputLocale("te", "language")).toBe("en-IN");
    expect(resolveSpeechInputLocale("ta", "name")).toBe("en-IN");
    expect(resolveSpeechInputLocale("hi", "purpose")).toBe("hi-IN");
    expect(resolveSpeechInputLocale("te", "amount")).toBe("te-IN");
    expect(resolveSpeechInputLocale("ta", "notes")).toBe("ta-IN");
  });

  it("handles normal result and reports states starting -> listening -> speechDetected -> processing -> idle", async () => {
    FakeRecognition.reset();
    const states: ListenState[] = [];
    const engine = createBrowserSpeechEngine({
      isSecureContext: true,
      getConstructor: () => FakeRecognition,
    });

    const promise = engine.listen({
      lang: "hi",
      expect: "purpose",
      onState: (s) => states.push(s),
    });

    await vi.waitFor(() => expect(FakeRecognition.instances.length).toBe(1));
    const rec = FakeRecognition.instances[0];
    expect(rec.lang).toBe("hi-IN");
    expect(rec.continuous).toBe(false);
    expect(rec.interimResults).toBe(true);
    expect(rec.maxAlternatives).toBe(3);

    rec.onaudiostart?.();
    rec.onspeechstart?.();
    rec.onresult?.({
      results: {
        length: 1,
        0: Object.assign(
          [
            { transcript: "पैसे जमा करने हैं", confidence: 0.92 },
            { transcript: "पैसे जमा करना है", confidence: 0.8 },
          ],
          { isFinal: true, length: 2 },
        ),
      },
    });
    rec.finish();

    const res = await promise;
    expect(res).toEqual({
      alternatives: ["पैसे जमा करने हैं", "पैसे जमा करना है"],
      engine: "browser",
    });
    expect(states).toEqual(["starting", "listening", "speechDetected", "processing", "idle"]);
  });

  it("never joins repeated Android results across events and returns last interim if ended without final", async () => {
    FakeRecognition.reset();
    const engine = createBrowserSpeechEngine({
      isSecureContext: true,
      getConstructor: () => FakeRecognition,
    });

    const firstPromise = engine.listen({ lang: "en", expect: "amount" });
    await vi.waitFor(() => expect(FakeRecognition.instances.length).toBe(1));
    const rec1 = FakeRecognition.instances[0];

    // Android Chrome emits result[0] then cumulative result[1]; only latest result[1] must be taken
    rec1.onresult?.({
      results: {
        length: 2,
        0: Object.assign([{ transcript: "twelve", confidence: 0 }], {
          isFinal: true,
          length: 1,
        }),
        1: Object.assign([{ transcript: "twelve thousand", confidence: 0 }], {
          isFinal: true,
          length: 1,
        }),
      },
    });
    rec1.finish();
    expect(await firstPromise).toEqual({
      alternatives: ["twelve thousand"],
      engine: "browser",
    });

    // Turn ending with only interim text -> returns last interim text
    const interimSeen: string[] = [];
    const secondPromise = engine.listen({
      lang: "te",
      expect: "yesno",
      onInterim: (t) => interimSeen.push(t),
    });
    await vi.waitFor(() => expect(FakeRecognition.instances.length).toBe(2));
    const rec2 = FakeRecognition.instances[1];
    rec2.onresult?.({
      results: {
        length: 1,
        0: Object.assign([{ transcript: "అవునండి" }], {
          isFinal: false,
          length: 1,
        }),
      },
    });
    rec2.finish();
    expect(interimSeen).toEqual(["అవునండి"]);
    expect(await secondPromise).toEqual({
      alternatives: ["అవునండి"],
      engine: "browser",
    });
  });

  it("handles no-speech and not-allowed errors cleanly on onend", async () => {
    FakeRecognition.reset();
    const engine = createBrowserSpeechEngine({
      isSecureContext: true,
      getConstructor: () => FakeRecognition,
    });

    const noSpeechPromise = engine.listen({ lang: "en", expect: "purpose" });
    await vi.waitFor(() => expect(FakeRecognition.instances.length).toBe(1));
    FakeRecognition.instances[0].onerror?.({ error: "no-speech" });
    FakeRecognition.instances[0].finish();

    await expect(noSpeechPromise).rejects.toMatchObject({
      code: "no-speech",
      messageKey: "error.noisy",
      offerRetry: true,
    });

    const blockedPromise = engine.listen({ lang: "en", expect: "purpose" });
    await vi.waitFor(() => expect(FakeRecognition.instances.length).toBe(2));
    FakeRecognition.instances[1].onerror?.({ error: "not-allowed" });
    FakeRecognition.instances[1].finish();

    await expect(blockedPromise).rejects.toMatchObject({
      code: "not-allowed",
      messageKey: "error.micBlocked",
      showButtons: true,
      showAllowMicGuide: true,
    });
  });

  it("supports cancel() and prevents InvalidStateError on double start by awaiting onend", async () => {
    FakeRecognition.reset();
    const engine = createBrowserSpeechEngine({
      isSecureContext: true,
      getConstructor: () => FakeRecognition,
    });

    const firstPromise = engine.listen({ lang: "en", expect: "purpose" });
    await vi.waitFor(() => expect(FakeRecognition.instances.length).toBe(1));
    const firstRec = FakeRecognition.instances[0];
    // Delay onend after abort to prove second listen waits for firstRec.onend!
    firstRec.autoFinishOnAbort = false;

    const secondPromise = engine.listen({ lang: "hi", expect: "amount" });
    expect(firstRec.aborted).toBe(true);
    // Second recognition must NOT be constructed/started yet while firstRec hasn't fired onend
    expect(FakeRecognition.instances.length).toBe(1);

    // Now fire firstRec.onend
    firstRec.finish();
    await expect(firstPromise).rejects.toBeInstanceOf(SpeechInputFailure);

    await vi.waitFor(() => expect(FakeRecognition.instances.length).toBe(2));
    expect(FakeRecognition.maxConcurrentActive).toBe(1);

    // Now test explicit cancel() on the second turn
    const cancelDone = engine.cancel();
    await expect(secondPromise).rejects.toMatchObject({ cancelled: true });
    await cancelDone;
  });

  it("for digits: beeps and listens once more when fewer than min(4, digitsNeeded) digits are heard, then joins both", async () => {
    FakeRecognition.reset();
    const playBeep = vi.fn().mockResolvedValue(undefined);
    const engine = createBrowserSpeechEngine({
      isSecureContext: true,
      getConstructor: () => FakeRecognition,
      playBeep,
    });

    const digitsPromise = engine.listen({
      lang: "te",
      expect: "digits",
      digitsNeeded: 8,
    });

    // First pause: older person says only 2 digits ("ఫైవ్ ఫోర్" -> "54" < min(4, 8))
    await vi.waitFor(() => expect(FakeRecognition.instances.length).toBe(1));
    FakeRecognition.instances[0].onresult?.({
      results: {
        length: 1,
        0: Object.assign([{ transcript: "ఫైవ్ ఫోర్", confidence: 0.9 }], {
          isFinal: true,
          length: 1,
        }),
      },
    });
    FakeRecognition.instances[0].finish();

    // Engine plays short beep and opens a NEW second recognition object
    await vi.waitFor(() => expect(FakeRecognition.instances.length).toBe(2));
    expect(playBeep).toHaveBeenCalledTimes(1);

    FakeRecognition.instances[1].onresult?.({
      results: {
        length: 1,
        0: Object.assign([{ transcript: "రెండు ఒకటి", confidence: 0.88 }], {
          isFinal: true,
          length: 1,
        }),
      },
    });
    FakeRecognition.instances[1].finish();

    const joined = await digitsPromise;
    expect(joined).toEqual({
      alternatives: ["ఫైవ్ ఫోర్ రెండు ఒకటి"],
      engine: "browser",
    });
  });

  it("does NOT force processLocally=true by default and clears starting spinner on onstart", async () => {
    FakeRecognition.reset();
    const states: ListenState[] = [];
    const engine = createBrowserSpeechEngine({
      isSecureContext: true,
      provider: {
        id: "browser-web-speech",
        displayName: "Fake Chromium",
        supportsOnDeviceHint: true,
        isAvailable: () => true,
        getConstructor: () => FakeRecognition,
        isOnDeviceSupported: () => true,
      },
    });

    const p = engine.listen({ lang: "te", expect: "purpose", onState: (s) => states.push(s) });
    await vi.waitFor(() => expect(FakeRecognition.instances.length).toBe(1));
    const rec = FakeRecognition.instances[0];
    expect(rec.lang).toBe("te-IN");
    expect(rec.processLocally).toBeUndefined();

    rec.onstart?.();
    expect(states).toContain("listening");
    rec.onresult?.({
      results: {
        length: 1,
        0: Object.assign([{ transcript: "డబ్బు జమ చేయాలి", confidence: 0.9 }], {
          isFinal: true,
          length: 1,
        }),
      },
    });
    rec.finish();
    expect((await p).alternatives).toEqual(["డబ్బు జమ చేయాలి"]);
  });
});

describe("V2 voice output & sentence splitting (src/speech/output)", () => {
  it("splits templates at {placeholders} into fixed /audio/<lang>/<key>__<index>.mp3 and digit_<d>.mp3 clips", () => {
    const plan = buildPlaybackPlan("en", "passbook.found", {
      last4: "6789",
      name: "LAKSHMI DEVI",
    });
    expect(plan[0]).toEqual({
      kind: "fixedClip",
      clipUrl: "/audio/en/passbook.found__0.mp3",
      fallbackText: "Found account ending in",
    });
    expect(plan[1]).toMatchObject({
      kind: "digitClip",
      clipUrl: "/audio/en/digit_6.mp3",
    });
  });

  it("splits multi-sentence prompts cleanly across English and Devanagari danda punctuation", () => {
    expect(splitIntoSentences("बटन दबाएँ। स्लिप साथी आपकी मदद करेगा।")).toEqual([
      "बटन दबाएँ।",
      "स्लिप साथी आपकी मदद करेगा।",
    ]);
  });

  it("plays nothing before unlock(), and enforces 250ms post-speech quiet window", async () => {
    const playAudioUrl = vi.fn().mockResolvedValue(true);
    const output = createVoiceOutput({}, { playAudioUrl });

    await output.speak("en", "purpose.ask");
    expect(playAudioUrl).not.toHaveBeenCalled();

    output.unlock();
    await output.speak("en", "purpose.ask");
    expect(playAudioUrl).toHaveBeenCalledTimes(1);

    const beforeWait = Date.now();
    await output.waitForQuiet(60);
    expect(Date.now() - beforeWait).toBeGreaterThanOrEqual(45);
  });

  it("falls back to Cloud TTS for fixed clips when both local MP3 and browser voice fail", async () => {
    const fakeBlob = new Blob(["audio"], { type: "audio/wav" });
    const playAudioUrl = vi.fn().mockResolvedValue(false);
    const hasBrowserVoiceForLang = vi.fn().mockResolvedValue(false);
    const speakWithBrowserVoice = vi.fn().mockResolvedValue(false);
    const fetchCloudTts = vi.fn().mockResolvedValue(fakeBlob);
    const playBlob = vi.fn().mockResolvedValue(true);

    const output = createVoiceOutput(
      {},
      { playAudioUrl, hasBrowserVoiceForLang, speakWithBrowserVoice, fetchCloudTts, playBlob },
    );
    output.unlock();
    const ok = await output.speak("te", "fdTenure.ask");

    expect(ok).toBe(true);
    expect(fetchCloudTts).toHaveBeenCalledTimes(1);
    expect(playBlob).toHaveBeenCalledWith(fakeBlob, expect.any(Object));
  });

  it("guards missing Tamil (ta) audio clips so zero 404 /audio/ta/ requests occur", () => {
    const plan = buildPlaybackPlan("ta", "purpose.ask");
    expect(plan[0]?.kind).toBe("fixedClip");
    if (plan[0]?.kind === "fixedClip") {
      expect(plan[0].clipUrl).toBe("");
    }
  });

  it("rescues interim transcript when browser fires no-speech error after hearing words", async () => {
    FakeRecognition.reset();
    const engine = createBrowserSpeechEngine({
      isSecureContext: true,
      getConstructor: () => FakeRecognition,
    });
    const promise = engine.listen({ lang: "hi", expect: "amount" });
    await vi.waitFor(() => expect(FakeRecognition.instances.length).toBe(1));
    const rec = FakeRecognition.instances[0];
    rec.onaudiostart?.();
    rec.onresult?.({
      results: {
        length: 1,
        0: Object.assign([{ transcript: "दो हजार" }], { isFinal: false, length: 1 }),
      },
    });
    rec.onerror?.({ error: "no-speech" });
    rec.finish();

    expect(await promise).toEqual({
      alternatives: ["दो हजार"],
      engine: "browser",
    });
  });

  it("does not deadlock cancel() when browser fails to emit onend after abort()", async () => {
    FakeRecognition.reset();
    const engine = createBrowserSpeechEngine({
      isSecureContext: true,
      getConstructor: () => FakeRecognition,
      cancelTimeoutMs: 40,
    });
    const p = engine.listen({ lang: "en", expect: "purpose" });
    await vi.waitFor(() => expect(FakeRecognition.instances.length).toBe(1));
    const rec = FakeRecognition.instances[0];
    rec.autoFinishOnAbort = false;

    const start = Date.now();
    await engine.cancel();
    expect(Date.now() - start).toBeLessThan(300);
    expect(engine.isActive).toBe(false);
    // Cleanly settle orphaned promise
    rec.finish();
    await expect(p).rejects.toBeInstanceOf(SpeechInputFailure);
  });

  it("never calls /api/speak in local mode when local MP3 fails and OS voice is missing", async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const output = createVoiceOutput(
      {},
      {
        playAudioUrl: vi.fn().mockResolvedValue(false),
        hasBrowserVoiceForLang: vi.fn().mockResolvedValue(false),
        speakWithBrowserVoice: vi.fn().mockResolvedValue(false),
      },
    );
    output.unlock();
    const ok = await output.speak("te", "purpose.ask");
    expect(ok).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("queries speechSynthesis voices only once inside listAvailableVoiceLanguages()", async () => {
    const getVoicesSpy = vi.fn().mockReturnValue([
      { name: "Google Indian English", lang: "en-IN" },
      { name: "Google Hindi", lang: "hi-IN" },
    ]);
    const originalWindow = globalThis.window;
    vi.stubGlobal("window", {
      speechSynthesis: {
        getVoices: getVoicesSpy,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
    });
    try {
      const langs = await listAvailableVoiceLanguages();
      expect(langs).toEqual({
        en: "Google Indian English",
        hi: "Google Hindi",
        te: null,
        ta: null,
      });
      expect(getVoicesSpy).toHaveBeenCalledTimes(1);
    } finally {
      vi.stubGlobal("window", originalWindow);
    }
  });
});
