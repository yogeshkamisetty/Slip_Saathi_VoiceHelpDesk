import { describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "./app";
import { createStore } from "./store";
import { createGeminiService, type GeminiInteractionsClient } from "./gemini";

describe("Slip Saathi backend API", () => {
  describe("without GEMINI_API_KEY configured", () => {
    it("does not instantiate a Gemini client when GEMINI_API_KEY is empty or whitespace", () => {
      const emptySvc = createGeminiService({
        GEMINI_API_KEY: "",
        GEMINI_MODEL: "gemini-3.8-flash",
        GEMINI_TTS_MODEL: "gemini-3.8-flash-tts",
      });
      const blankSvc = createGeminiService({
        GEMINI_API_KEY: "   ",
        GEMINI_MODEL: "gemini-3.8-flash",
        GEMINI_TTS_MODEL: "gemini-3.8-flash-tts",
      });
      expect(emptySvc.isEnabled).toBe(false);
      expect(blankSvc.isEnabled).toBe(false);
    });

    it("returns health features false when key is empty", async () => {
      const app = createApp(
        { GEMINI_API_KEY: "", STAFF_PASSCODE: "demo123" },
        { silentLogs: true },
      );

      const res = await request(app).get("/api/health");
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        ok: true,
        features: {
          passbook: false,
          cloudVoice: false,
        },
      });
      expect(res.headers["content-security-policy"]).toContain("default-src 'self'");
      expect(res.headers["content-security-policy"]).not.toContain("upgrade-insecure-requests");
    });

    it("returns 503 KEY_NOT_SET on /api/passbook even with a 2 MB body (not 413)", async () => {
      const app = createApp(
        { GEMINI_API_KEY: "", STAFF_PASSCODE: "demo123" },
        { silentLogs: true },
      );
      const twoMbBase64 = "A".repeat(2 * 1024 * 1024);

      const res = await request(app).post("/api/passbook").send({
        imageBase64: twoMbBase64,
        mimeType: "image/jpeg",
      });

      expect(res.status).toBe(503);
      expect(res.body).toEqual({ error: "KEY_NOT_SET" });
    });

    it("enforces 100kb body limit on non-passbook routes", async () => {
      const app = createApp(
        { GEMINI_API_KEY: "", STAFF_PASSCODE: "demo123" },
        { silentLogs: true },
      );
      const oversized = "x".repeat(150 * 1024);

      const res = await request(app).post("/api/tickets").send({
        branchCode: "B1",
        type: "help",
        message: oversized,
        lang: "en",
      });

      expect(res.status).toBe(413);
    });

    it("returns 503 KEY_NOT_SET on /api/speak when key is empty", async () => {
      const app = createApp(
        { GEMINI_API_KEY: "", STAFF_PASSCODE: "demo123" },
        { silentLogs: true },
      );

      const res = await request(app).post("/api/speak").send({
        text: "Namaste",
        lang: "hi",
      });

      expect(res.status).toBe(503);
      expect(res.body).toEqual({ error: "KEY_NOT_SET" });
    });
  });

  describe("tickets, privacy redaction, tokens, expiration, and passcode auth", () => {
    it("rejects maskedAccount with 5 or more digits with 400 BAD_REQUEST", async () => {
      const app = createApp({ STAFF_PASSCODE: "demo123" }, { silentLogs: true });

      const res = await request(app).post("/api/tickets").send({
        branchCode: "GSB-0142",
        type: "deposit",
        maskedAccount: "XXXX 12345",
        name: "SAVITRI DEVI",
        amount: 1500,
        lang: "hi",
      });

      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "BAD_REQUEST" });
    });

    it("counts tokens A-001, A-002 and redacts 6+ digit runs in message with XXXX", async () => {
      let fakeNow = new Date("2026-04-18T09:00:00.000Z").getTime();
      const store = createStore(() => fakeNow);
      const app = createApp({ STAFF_PASSCODE: "secret99" }, { store, silentLogs: true });

      const first = await request(app).post("/api/tickets").send({
        branchCode: "GSB-0142",
        type: "help",
        helpCategory: "passbook",
        message: "My account is 1234 5678 9012 please help",
        maskedAccount: "XXXX XXXX 4521",
        lang: "en",
      });
      expect(first.status).toBe(201);
      expect(first.body.token).toBe("A-001");
      expect(typeof first.body.id).toBe("string");

      const second = await request(app).post("/api/tickets").send({
        branchCode: "GSB-0142",
        type: "deposit",
        maskedAccount: "XXXX XXXX 8899",
        name: "RAMESH",
        amount: 500,
        lang: "te",
      });
      expect(second.status).toBe(201);
      expect(second.body.token).toBe("A-002");

      const wrongShort = await request(app)
        .get("/api/tickets?branch=GSB-0142")
        .set("X-Staff-Passcode", "bad");
      expect(wrongShort.status).toBe(401);

      const wrongSameLength = await request(app)
        .get("/api/tickets?branch=GSB-0142")
        .set("X-Staff-Passcode", "wrong999");
      expect(wrongSameLength.status).toBe(401);

      const listed = await request(app)
        .get("/api/tickets?branch=GSB-0142")
        .set("X-Staff-Passcode", "secret99");
      expect(listed.status).toBe(200);
      expect(listed.body.tickets).toHaveLength(2);
      expect(listed.body.tickets[0].message).toBe("My account is XXXX please help");

      const patched = await request(app)
        .patch(`/api/tickets/${first.body.id}`)
        .set("X-Staff-Passcode", "secret99")
        .send({ status: "served" });
      expect(patched.status).toBe(204);

      fakeNow += 2 * 60 * 60 * 1000 + 1000;
      const afterTwoHours = await request(app)
        .get("/api/tickets?branch=GSB-0142")
        .set("X-Staff-Passcode", "secret99");
      expect(afterTwoHours.body.tickets).toHaveLength(0);

      fakeNow = new Date("2026-04-19T09:00:00.000Z").getTime();
      const nextDayTicket = await request(app).post("/api/tickets").send({
        branchCode: "GSB-0142",
        type: "withdraw",
        lang: "ta",
      });
      expect(nextDayTicket.status).toBe(201);
      expect(nextDayTicket.body.token).toBe("A-001");
    });
  });

  describe("metrics and unknown /api fallback", () => {
    it("records session metrics and protects GET /api/metrics with passcode", async () => {
      const app = createApp({ STAFF_PASSCODE: "demo123" }, { silentLogs: true });

      const postOne = await request(app).post("/api/metrics").send({
        event: "completed",
        lang: "hi",
        mode: "voice",
        seconds: 80,
        retries: 2,
        usedPassbook: true,
      });
      expect(postOne.status).toBe(204);

      const postTwo = await request(app).post("/api/metrics").send({
        event: "staff_called",
        lang: "te",
        mode: "test",
        seconds: 45,
        retries: 1,
        usedPassbook: false,
      });
      expect(postTwo.status).toBe(204);

      const unauth = await request(app).get("/api/metrics");
      expect(unauth.status).toBe(401);

      const metrics = await request(app).get("/api/metrics").set("X-Staff-Passcode", "demo123");
      expect(metrics.status).toBe(200);
      expect(metrics.body).toEqual({
        slipsToday: 1,
        avgSeconds: 80,
        retries: 3,
        staffCalls: 1,
        byLang: { en: 0, hi: 1, te: 1, ta: 0 },
      });
    });

    it("returns JSON 404 for unknown /api paths", async () => {
      const app = createApp({}, { silentLogs: true });
      const res = await request(app).get("/api/does-not-exist");
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: "NOT_FOUND" });
      expect(res.headers["cache-control"]).toBe("no-store");
    });

    it("enforces strict CORS_ORIGIN when configured and keeps /api uncached", async () => {
      const app = createApp(
        {
          STAFF_PASSCODE: "demo123",
          CORS_ORIGIN: "https://slip-saathi.vercel.app, https://slip-saathi.web.app",
        },
        { silentLogs: true },
      );

      const allowedPreflight = await request(app)
        .options("/api/tickets")
        .set("Origin", "https://slip-saathi.vercel.app");
      expect(allowedPreflight.status).toBe(204);
      expect(allowedPreflight.headers["access-control-allow-origin"]).toBe(
        "https://slip-saathi.vercel.app",
      );
      expect(allowedPreflight.headers["access-control-allow-headers"]).toContain(
        "X-Staff-Passcode",
      );

      const blockedRes = await request(app)
        .get("/api/health")
        .set("Origin", "https://evil.example.com");
      expect(blockedRes.status).toBe(200);
      expect(blockedRes.headers["access-control-allow-origin"]).toBeUndefined();
      expect(blockedRes.headers["cache-control"]).toBe("no-store");
    });

    it("keeps staff GET /api/tickets polling separate from public POST /api/tickets 30/min limit", async () => {
      const app = createApp({ STAFF_PASSCODE: "demo123" }, { silentLogs: true });
      // Simulate 35 staff polls (over 30/min) — must succeed and NOT block customer POST /api/tickets
      for (let i = 0; i < 35; i += 1) {
        const pollRes = await request(app)
          .get("/api/tickets?branch=GSB-0142")
          .set("X-Staff-Passcode", "demo123");
        expect(pollRes.status).toBe(200);
      }
      const customerPost = await request(app).post("/api/tickets").send({
        branchCode: "GSB-0142",
        type: "deposit",
        lang: "en",
      });
      expect(customerPost.status).toBe(201);
    });
  });

  describe("Gemini passbook and TTS integration with mocked client", () => {
    it("parses valid passbook, rejects unreadable/invalid account numbers with 422, and caches TTS audio", async () => {
      const createMock = vi.fn();
      const mockClient: GeminiInteractionsClient = {
        interactions: { create: createMock },
      };

      const app = createApp(
        {
          GEMINI_API_KEY: "fake-key-for-test",
          GEMINI_MODEL: "gemini-3.8-flash",
          GEMINI_TTS_MODEL: "gemini-3.8-flash-tts",
        },
        { geminiClient: mockClient, silentLogs: true },
      );

      const health = await request(app).get("/api/health");
      expect(health.body.features).toEqual({
        passbook: true,
        cloudVoice: true,
      });

      createMock.mockResolvedValueOnce({
        output_text: JSON.stringify({
          account_number: "123456784521",
          holder_name: "SAVITRI DEVI",
          ifsc: "GSBK0000142",
          bank_name: "Grameen Sahakari Bank (Demo)",
          readable: true,
          confidence: 0.96,
        }),
      });

      const okPassbook = await request(app).post("/api/passbook").send({
        imageBase64: "ZmFrZS1qcGVn",
        mimeType: "image/jpeg",
      });
      expect(okPassbook.status).toBe(200);
      expect(okPassbook.body).toEqual({
        accountNumber: "123456784521",
        name: "SAVITRI DEVI",
        ifsc: "GSBK0000142",
        bankName: "Grameen Sahakari Bank (Demo)",
        confidence: 0.96,
      });

      createMock.mockResolvedValueOnce({
        output_text: JSON.stringify({
          account_number: "12345",
          holder_name: "SAVITRI DEVI",
          readable: true,
        }),
      });
      const badDigits = await request(app).post("/api/passbook").send({
        imageBase64: "ZmFrZS1qcGVn",
        mimeType: "image/jpeg",
      });
      expect(badDigits.status).toBe(422);
      expect(badDigits.body).toEqual({ error: "UNREADABLE" });

      createMock.mockRejectedValueOnce(
        Object.assign(new Error("429 Resource exhausted"), { status: 429 }),
      );
      const busyRes = await request(app).post("/api/passbook").send({
        imageBase64: "ZmFrZS1qcGVn",
        mimeType: "image/jpeg",
      });
      expect(busyRes.status).toBe(429);
      expect(busyRes.body).toEqual({ error: "BUSY" });

      const sampleWav = Buffer.from("RIFF-FAKE-WAV");
      createMock.mockResolvedValueOnce({
        output_audio: { data: sampleWav.toString("base64") },
      });

      const speakFirst = await request(app)
        .post("/api/speak")
        .send({ text: "Please tell your name", lang: "en" });
      expect(speakFirst.status).toBe(200);
      expect(speakFirst.headers["content-type"]).toContain("audio/wav");
      expect(Buffer.from(speakFirst.body).equals(sampleWav)).toBe(true);

      const callsBeforeCached = createMock.mock.calls.length;
      const speakCached = await request(app)
        .post("/api/speak")
        .send({ text: "Please tell your name", lang: "en" });
      expect(speakCached.status).toBe(200);
      expect(createMock.mock.calls.length).toBe(callsBeforeCached);
    });

    it("accepts fd and address ticket types on /api/tickets", async () => {
      const app = createApp({ STAFF_PASSCODE: "demo123" }, { silentLogs: true });

      const fdRes = await request(app).post("/api/tickets").send({
        branchCode: "GSB-0142",
        type: "fd",
        helpCategory: "2 Years",
        message: "FD Tenure: 2 Years",
        maskedAccount: "XXXX XXXX 4521",
        name: "SAVITRI DEVI",
        amount: 50000,
        lang: "te",
      });
      expect(fdRes.status).toBe(201);

      const addrRes = await request(app).post("/api/tickets").send({
        branchCode: "GSB-0142",
        type: "address",
        maskedAccount: "XXXX XXXX 4521",
        name: "SAVITRI DEVI",
        lang: "en",
      });
      expect(addrRes.status).toBe(201);
    });
  });
});
