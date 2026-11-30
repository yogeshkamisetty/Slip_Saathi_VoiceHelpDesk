import type { FlowType, Lang, Ticket } from "./types";

export interface HealthResponse {
  ok: boolean;
  features: {
    passbook: boolean;
    cloudVoice: boolean;
  };
}

export interface CreateTicketRequest {
  branchCode: string;
  type: FlowType | "help";
  helpCategory?: string;
  message?: string;
  maskedAccount?: string;
  name?: string;
  amount?: number;
  lang: Lang;
}

export interface CreateTicketResponse {
  id: string;
  token: string;
}

export interface MetricsEventRequest {
  event: "completed" | "abandoned" | "staff_called";
  lang: Lang;
  mode: "voice" | "test";
  seconds: number;
  retries: number;
  usedPassbook: boolean;
}

export interface MetricsSummaryResponse {
  slipsToday: number;
  avgSeconds: number;
  retries: number;
  staffCalls: number;
  byLang: Record<Lang, number>;
}

export interface PassbookScanResponse {
  accountNumber: string;
  name: string;
  ifsc: string;
  bankName: string;
  confidence: number;
}

export class ApiHttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
  ) {
    super(code);
    this.name = "ApiHttpError";
  }
}

type ModeListener = (isPreview: boolean) => void;

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").trim().replace(/\/+$/, "");

export function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

let previewFallbackActive = false;
let healthProbePromise: Promise<HealthResponse> | null = null;
const listeners = new Set<ModeListener>();

function setPreviewMode(next: boolean): void {
  if (previewFallbackActive !== next) {
    previewFallbackActive = next;
    listeners.forEach((listener) => listener(previewFallbackActive));
  }
}

export function isPreviewMode(): boolean {
  return previewFallbackActive;
}

export function subscribePreviewMode(listener: ModeListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function retryHealth(): Promise<HealthResponse> {
  healthProbePromise = null;
  return getHealth();
}

// In-browser fallback state used ONLY when /api/health fails (no server running)
const MOCK_PASSCODE = "demo123";
let mockTokenCounter = 2;
let mockTickets: (Ticket & { branchCode: string })[] = [
  {
    id: "preview-1",
    token: "A-001",
    branchCode: "GSB-0142",
    type: "deposit",
    maskedAccount: "XXXX XXXX 4521",
    name: "SAVITRI DEVI",
    amount: 150000,
    lang: "hi",
    createdAt: "10:42 AM",
    status: "waiting",
  },
  {
    id: "preview-2",
    token: "A-002",
    branchCode: "GSB-0142",
    type: "withdraw",
    maskedAccount: "XXXX XXXX 8064",
    name: "K. LAKSHMAMMA",
    amount: 4500,
    lang: "te",
    createdAt: "10:38 AM",
    status: "waiting",
  },
];
let mockMetrics: MetricsSummaryResponse = {
  slipsToday: 12,
  avgSeconds: 92,
  retries: 4,
  staffCalls: 2,
  byLang: { en: 2, hi: 5, te: 3, ta: 2 },
};

function redactPreviewDigits(message: string): string {
  return message.replace(/\d(?:[ -]*\d){5,}/g, "XXXX");
}

function assertPreviewPasscode(passcode: string): void {
  if (passcode !== MOCK_PASSCODE) {
    throw new ApiHttpError(401, "UNAUTHORIZED");
  }
}

function createSilentWavBlob(): Blob {
  const sampleRate = 8000;
  const numSamples = 800;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);
  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };
  writeString(0, "RIFF");
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, numSamples * 2, true);
  return new Blob([buffer], { type: "audio/wav" });
}

async function parseErrorCode(res: Response): Promise<string> {
  try {
    const payload = (await res.json()) as { error?: string };
    return payload?.error ?? `HTTP_${res.status}`;
  } catch {
    return `HTTP_${res.status}`;
  }
}

// 1. GET /api/health
export async function getHealth(): Promise<HealthResponse> {
  if (!healthProbePromise) {
    healthProbePromise = (async () => {
      try {
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 5000);
        const res = await fetch(apiUrl("/api/health"), {
          method: "GET",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        window.clearTimeout(timeoutId);

        const contentType = res.headers.get("content-type") ?? "";
        if (!res.ok || !contentType.includes("application/json")) {
          throw new Error("Health endpoint unavailable");
        }
        const data = (await res.json()) as HealthResponse;
        if (!data || data.ok !== true || !data.features) {
          throw new Error("Unexpected health response");
        }
        setPreviewMode(false);
        return data;
      } catch {
        setPreviewMode(true);
        return {
          ok: true,
          features: {
            passbook: false,
            cloudVoice: false,
          },
        };
      }
    })();
  }
  return healthProbePromise;
}

// 2. POST /api/tickets
export async function createTicket(input: CreateTicketRequest): Promise<CreateTicketResponse> {
  await getHealth();
  if (previewFallbackActive) {
    if ((input.maskedAccount?.match(/\d/g)?.length ?? 0) > 4) {
      throw new ApiHttpError(400, "BAD_REQUEST");
    }
    mockTokenCounter += 1;
    const token = `A-${String(mockTokenCounter).padStart(3, "0")}`;
    const id = `preview-${mockTokenCounter}`;
    mockTickets = [
      {
        id,
        token,
        branchCode: input.branchCode,
        type: input.type,
        helpCategory: input.helpCategory,
        message: input.message ? redactPreviewDigits(input.message) : undefined,
        maskedAccount: input.maskedAccount,
        name: input.name,
        amount: input.amount,
        lang: input.lang,
        createdAt: new Date().toLocaleTimeString("en-IN", {
          hour: "2-digit",
          minute: "2-digit",
        }),
        status: "waiting",
      },
      ...mockTickets,
    ];
    return { id, token };
  }

  const res = await fetch(apiUrl("/api/tickets"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new ApiHttpError(res.status, await parseErrorCode(res));
  }
  return (await res.json()) as CreateTicketResponse;
}

// 3. GET /api/tickets?branch=CODE
export async function getTickets(branch: string, passcode: string): Promise<{ tickets: Ticket[] }> {
  await getHealth();
  if (previewFallbackActive) {
    assertPreviewPasscode(passcode);
    const filtered = mockTickets
      .filter((t) => (!branch ? true : t.branchCode === branch))
      .map(({ branchCode: _branchCode, ...ticket }) => ticket);
    return { tickets: filtered };
  }

  const query = branch ? `?branch=${encodeURIComponent(branch)}` : "";
  const res = await fetch(apiUrl(`/api/tickets${query}`), {
    method: "GET",
    headers: { "X-Staff-Passcode": passcode },
  });
  if (!res.ok) {
    throw new ApiHttpError(res.status, await parseErrorCode(res));
  }
  return (await res.json()) as { tickets: Ticket[] };
}

// 4. PATCH /api/tickets/:id
export async function serveTicket(id: string, passcode: string): Promise<void> {
  await getHealth();
  if (previewFallbackActive) {
    assertPreviewPasscode(passcode);
    mockTickets = mockTickets.map((t) => (t.id === id ? { ...t, status: "served" } : t));
    return;
  }

  const res = await fetch(apiUrl(`/api/tickets/${encodeURIComponent(id)}`), {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "X-Staff-Passcode": passcode,
    },
    body: JSON.stringify({ status: "served" }),
  });
  if (!res.ok) {
    throw new ApiHttpError(res.status, await parseErrorCode(res));
  }
}

// 5. POST /api/metrics
export async function postMetrics(input: MetricsEventRequest): Promise<void> {
  await getHealth();
  if (previewFallbackActive) {
    const nextCompleted =
      input.event === "completed" ? mockMetrics.slipsToday + 1 : mockMetrics.slipsToday;
    const nextAvg =
      input.event === "completed"
        ? Math.round(
            (mockMetrics.avgSeconds * mockMetrics.slipsToday + input.seconds) / nextCompleted,
          )
        : mockMetrics.avgSeconds;
    mockMetrics = {
      slipsToday: nextCompleted,
      avgSeconds: nextAvg,
      retries: mockMetrics.retries + input.retries,
      staffCalls: mockMetrics.staffCalls + (input.event === "staff_called" ? 1 : 0),
      byLang: {
        ...mockMetrics.byLang,
        [input.lang]: mockMetrics.byLang[input.lang] + 1,
      },
    };
    return;
  }

  const res = await fetch(apiUrl("/api/metrics"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new ApiHttpError(res.status, await parseErrorCode(res));
  }
}

// 6. GET /api/metrics
export async function getMetrics(passcode: string): Promise<MetricsSummaryResponse> {
  await getHealth();
  if (previewFallbackActive) {
    assertPreviewPasscode(passcode);
    return { ...mockMetrics, byLang: { ...mockMetrics.byLang } };
  }

  const res = await fetch(apiUrl("/api/metrics"), {
    method: "GET",
    headers: { "X-Staff-Passcode": passcode },
  });
  if (!res.ok) {
    throw new ApiHttpError(res.status, await parseErrorCode(res));
  }
  return (await res.json()) as MetricsSummaryResponse;
}

// 7. POST /api/passbook
export async function readPassbook(
  imageBase64: string,
  mimeType: "image/jpeg" = "image/jpeg",
): Promise<PassbookScanResponse> {
  await getHealth();
  if (previewFallbackActive) {
    return {
      accountNumber: "50123456789",
      name: "LAKSHMI DEVI",
      ifsc: "GSBK0000142",
      bankName: "Grameen Sahakari Bank (Demo)",
      confidence: 0.95,
    };
  }

  const res = await fetch(apiUrl("/api/passbook"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ imageBase64, mimeType }),
  });
  if (!res.ok) {
    throw new ApiHttpError(res.status, await parseErrorCode(res));
  }
  return (await res.json()) as PassbookScanResponse;
}

// 8. POST /api/speak
export async function speak(
  text: string,
  lang: Lang,
  timeoutMs: number = 5_000,
  externalSignal?: AbortSignal,
): Promise<Blob> {
  await getHealth();
  if (previewFallbackActive) {
    return createSilentWavBlob();
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener("abort", onExternalAbort, { once: true });

  try {
    const res = await fetch(apiUrl("/api/speak"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, lang }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new ApiHttpError(res.status, await parseErrorCode(res));
    }
    return await res.blob();
  } finally {
    window.clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}
