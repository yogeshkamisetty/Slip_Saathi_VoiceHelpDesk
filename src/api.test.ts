import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiHttpError, createTicket, getDemoSms, getHealth, retryHealth } from "./api";
import { formatDemoSmsError } from "./components/DemoSmsDrawer";
import { submitTicketAndPrint } from "./logic/printSlip";

describe("api demo SMS auth handling", () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    globalThis.window = originalWindow;
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("throws ApiHttpError(401) when /api/demo/sms requires staff login in remote mode", async () => {
    vi.stubEnv("VITE_DATA_MODE", "remote");
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "UNAUTHORIZED", message: "Login required." }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    ) as unknown as typeof fetch;

    await expect(getDemoSms()).rejects.toMatchObject({
      name: "ApiHttpError",
      status: 401,
      code: "UNAUTHORIZED",
    } satisfies Partial<ApiHttpError>);
  });

  it("formats a clear staff-login prompt when DemoSmsDrawer receives 401", () => {
    const msg = formatDemoSmsError(new ApiHttpError(401, "UNAUTHORIZED", "Login required."));
    expect(msg).toMatch(/Staff login required/i);
  });

  it("does not return a fake A-001 token when remote server is unreachable", async () => {
    vi.stubEnv("VITE_DATA_MODE", "remote");
    globalThis.window = {
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
    } as unknown as Window & typeof globalThis;
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError("Failed to fetch")) as unknown as typeof fetch;

    await retryHealth();
    await getHealth();

    await expect(
      createTicket({
        branchCode: "GSB-0142",
        type: "deposit",
        amount: 1000,
        lang: "en",
      }),
    ).rejects.toThrow(/Failed to fetch/);
  });

  it("aborts printing and calls onError when ticket creation fails", async () => {
    const onPrint = vi.fn();
    const onError = vi.fn();

    await submitTicketAndPrint({
      slip: {
        bankName: "Grameen Sahakari Bank",
        branchName: "Rampur",
        branchCode: "GSB-0142",
        date: "2026-12-10",
        type: "deposit",
        name: "SAVITRI DEVI",
        accountNumber: "123456784521",
        amount: 1000,
        amountWords: "One thousand rupees only",
      },
      ticketPayload: {
        branchCode: "GSB-0142",
        type: "deposit",
        amount: 1000,
        lang: "en",
      },
      createTicketFn: vi.fn().mockRejectedValue(new TypeError("Failed to fetch")),
      idempotencyKey: "test-key-1",
      onPrint,
      onError,
    });

    expect(onPrint).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith(
      "Unable to reach the banking server. No slip was printed.",
    );
  });
});
