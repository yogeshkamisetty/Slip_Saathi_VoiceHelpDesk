import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiHttpError, getDemoSms } from "./api";
import { formatDemoSmsError } from "./components/DemoSmsDrawer";

describe("api demo SMS auth handling", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("throws ApiHttpError(401) when /api/demo/sms requires staff login", async () => {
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
});
