import type {
  BankBranch,
  CustomerSession,
  FlowType,
  Lang,
  StaffSession,
  Ticket,
} from "./types";

export interface HealthResponse {
  ok: boolean;
  features: {
    passbook: boolean;
    cloudVoice: boolean;
  };
  demoSmsMode?: string;
}

export interface CreateTicketRequest {
  branchCode: string;
  type: FlowType | "help";
  helpCategory?: string;
  message?: string;
  maskedAccount?: string;
  name?: string;
  amount?: number;
  fdTenure?: string;
  newAddress?: string;
  accountId?: number;
  otpVerificationToken?: string;
  lang: Lang;
}

export interface CreateTicketResponse {
  id: string;
  token: string;
  status?: string;
  priority?: string;
}

export interface NewAccountRequest {
  bankCode: string;
  holderName: string;
  mobileNumber: string;
  dateOfBirth?: string;
  address: string;
  kycIdType: "AADHAAR" | "VOTER_ID" | "PAN";
  kycIdLast4: string;
  accountType: "SAVINGS" | "JAN_DHAN";
  initialDeposit: number;
  preferredLang: Lang;
}

export interface NewAccountResponse {
  accountId: number;
  bankCode: string;
  bankName: string;
  branchName: string;
  maskedAccount: string;
  maskedMobile: string;
  status: string;
  kycStatus: string;
  message: string;
}

export interface OtpSendResponse {
  challengeId: string;
  maskedMobile: string;
  expiresInSeconds: number;
  purpose: string;
}

export interface OtpVerifyResponse {
  verified: boolean;
  verificationToken: string;
  availableBalance: number;
  holderName: string;
  currentAddress: string;
}

export interface AccountApplicationView {
  id: number;
  bankCode: string;
  maskedAccount: string;
  maskedMobile: string;
  holderName: string;
  accountType: string;
  kycIdType: string;
  kycIdLast4: string;
  address: string;
  balance: number;
  status: string;
  kycStatus: string;
  verifiedBy?: string;
  createdAt: string;
}

export interface StaffUserView {
  id: number;
  username: string;
  fullName: string;
  role: StaffSession["role"];
  zoneCode: string;
  active: boolean;
  failedAttempts: number;
  lockedUntil?: string;
}

export interface CreateStaffRequest {
  username: string;
  password: string;
  fullName: string;
  role: StaffSession["role"];
  zoneCode: "ALL" | "OFFICE_1" | "OFFICE_2";
}

export interface SmsNotificationView {
  id: number;
  maskedMobile: string;
  category: string;
  message: string;
  deliveryStatus: string;
  createdAt: string;
}

export interface AuditLogView {
  id: number;
  actorUsername: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId?: string;
  details?: string;
  createdAt: string;
}

export interface LedgerEntryView {
  id: number;
  accountId: number;
  entryType: string;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  description: string;
  performedBy: string;
  createdAt: string;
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
    public readonly serverMessage?: string,
  ) {
    super(serverMessage || code);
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
  return () => listeners.delete(listener);
}

export async function retryHealth(): Promise<HealthResponse> {
  healthProbePromise = null;
  return getHealth();
}

function createSilentWavBlob(): Blob {
  const sampleRate = 8000;
  const numSamples = 800;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);
  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) view.setUint8(offset + i, str.charCodeAt(i));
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

async function parseError(res: Response): Promise<ApiHttpError> {
  try {
    const payload = (await res.json()) as { error?: string; message?: string };
    return new ApiHttpError(res.status, payload?.error ?? `HTTP_${res.status}`, payload?.message);
  } catch {
    return new ApiHttpError(res.status, `HTTP_${res.status}`);
  }
}

export async function getHealth(): Promise<HealthResponse> {
  if (!healthProbePromise) {
    healthProbePromise = (async () => {
      try {
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 5000);
        const res = await fetch(apiUrl("/api/health"), {
          method: "GET",
          headers: { Accept: "application/json" },
          credentials: "include",
          signal: controller.signal,
        });
        window.clearTimeout(timeoutId);
        if (!res.ok) throw new Error("Health unavailable");
        const data = (await res.json()) as HealthResponse;
        setPreviewMode(false);
        return data;
      } catch {
        setPreviewMode(true);
        return { ok: true, features: { passbook: false, cloudVoice: false }, demoSmsMode: "offline" };
      }
    })();
  }
  return healthProbePromise;
}

export async function listBranches(): Promise<BankBranch[]> {
  await getHealth();
  if (previewFallbackActive) {
    return [
      {
        code: "GSB-0142",
        name: "Grameen Sahakari Bank",
        branchName: "Rampur Sub-Office (Main)",
        city: "Rampur, AP",
        ifscPrefix: "GSBK0000142",
        zoneCode: "OFFICE_1",
        accountLength: 12,
      },
      {
        code: "GSB-0143",
        name: "Grameen Sahakari Bank",
        branchName: "Tenali Sub-Office",
        city: "Tenali, AP",
        ifscPrefix: "GSBK0000143",
        zoneCode: "OFFICE_2",
        accountLength: 12,
      },
    ];
  }
  const res = await fetch(apiUrl("/api/banks"), { credentials: "include" });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as BankBranch[];
}

export async function lookupCustomer(identifier: string): Promise<CustomerSession> {
  const res = await fetch(apiUrl("/api/kiosk/lookup"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ identifier }),
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as CustomerSession;
}

export async function registerCustomer(input: NewAccountRequest): Promise<NewAccountResponse> {
  const res = await fetch(apiUrl("/api/onboarding/register"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(input),
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as NewAccountResponse;
}

export async function sendOtp(
  accountId: number,
  purpose: "WITHDRAW" | "FD" | "ADDRESS_CHANGE" | "ACCOUNT_LOGIN" | "BALANCE",
): Promise<OtpSendResponse> {
  const res = await fetch(apiUrl("/api/otp/send"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ accountId, purpose }),
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as OtpSendResponse;
}

export async function verifyOtp(challengeId: string, otp: string): Promise<OtpVerifyResponse> {
  const res = await fetch(apiUrl("/api/otp/verify"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ challengeId, otp }),
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as OtpVerifyResponse;
}

export async function createTicket(
  input: CreateTicketRequest,
  idempotencyKey?: string,
): Promise<CreateTicketResponse> {
  await getHealth();
  if (previewFallbackActive) {
    return { id: `preview-${Date.now()}`, token: "A-001", status: "WAITING", priority: "STANDARD" };
  }
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;

  const res = await fetch(apiUrl("/api/tickets"), {
    method: "POST",
    headers,
    credentials: "include",
    body: JSON.stringify(input),
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as CreateTicketResponse;
}

// ── Unified Auth (/api/auth/*) ───────────────────────────────────────────────

export async function loginStaff(username: string, password: string): Promise<StaffSession> {
  const res = await fetch(apiUrl("/api/auth/login"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as StaffSession;
}

export async function logoutStaff(): Promise<void> {
  await fetch(apiUrl("/api/auth/logout"), {
    method: "POST",
    credentials: "include",
  });
}

export async function getStaffSession(): Promise<StaffSession | null> {
  try {
    const res = await fetch(apiUrl("/api/auth/me"), {
      method: "GET",
      credentials: "include",
    });
    if (!res.ok) return null;
    return (await res.json()) as StaffSession;
  } catch {
    return null;
  }
}

// ── Role-Protected Staff & Manager APIs ──────────────────────────────────────

export async function getTickets(branch?: string): Promise<{ tickets: Ticket[] }> {
  const query = branch ? `?branch=${encodeURIComponent(branch)}` : "";
  const res = await fetch(apiUrl(`/api/tickets${query}`), {
    method: "GET",
    credentials: "include",
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as { tickets: Ticket[] };
}

export async function serveTicket(id: string): Promise<void> {
  const res = await fetch(apiUrl(`/api/staff/tickets/${encodeURIComponent(id)}/serve`), {
    method: "POST",
    credentials: "include",
  });
  if (!res.ok) throw await parseError(res);
}

export async function approveTicket(
  id: string,
  approve: boolean,
  remarks?: string,
): Promise<void> {
  const res = await fetch(apiUrl(`/api/staff/tickets/${encodeURIComponent(id)}/approve`), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ approve, remarks }),
  });
  if (!res.ok) throw await parseError(res);
}

export async function listStaffAccounts(status?: string): Promise<AccountApplicationView[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : "";
  const res = await fetch(apiUrl(`/api/staff/accounts${query}`), {
    method: "GET",
    credentials: "include",
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as AccountApplicationView[];
}

export async function verifyKycAccount(
  id: number,
  approve: boolean,
  remarks?: string,
): Promise<AccountApplicationView> {
  const res = await fetch(apiUrl(`/api/staff/accounts/${id}/verify`), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ approve, remarks }),
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as AccountApplicationView;
}

export async function getLedgerEntries(): Promise<LedgerEntryView[]> {
  const res = await fetch(apiUrl("/api/staff/ledger"), { credentials: "include" });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as LedgerEntryView[];
}

export async function listAdminStaff(): Promise<StaffUserView[]> {
  const res = await fetch(apiUrl("/api/admin/staff"), { credentials: "include" });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as StaffUserView[];
}

export async function createAdminStaff(input: CreateStaffRequest): Promise<StaffUserView> {
  const res = await fetch(apiUrl("/api/admin/staff"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(input),
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as StaffUserView;
}

export async function toggleAdminStaff(id: number): Promise<StaffUserView> {
  const res = await fetch(apiUrl(`/api/admin/staff/${id}/toggle`), {
    method: "PATCH",
    credentials: "include",
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as StaffUserView;
}

export async function getAuditLogs(): Promise<AuditLogView[]> {
  const res = await fetch(apiUrl("/api/admin/audit-logs"), { credentials: "include" });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as AuditLogView[];
}

export async function getMetrics(): Promise<MetricsSummaryResponse> {
  const res = await fetch(apiUrl("/api/metrics"), {
    method: "GET",
    credentials: "include",
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as MetricsSummaryResponse;
}

export async function postMetrics(input: MetricsEventRequest): Promise<void> {
  await getHealth();
  if (previewFallbackActive) return;
  const res = await fetch(apiUrl("/api/metrics"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(input),
  });
  if (!res.ok) throw await parseError(res);
}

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
      bankName: "Grameen Sahakari Bank",
      confidence: 0.95,
    };
  }
  const res = await fetch(apiUrl("/api/passbook"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ imageBase64, mimeType }),
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as PassbookScanResponse;
}

export async function speak(
  text: string,
  lang: Lang,
  timeoutMs: number = 5_000,
  externalSignal?: AbortSignal,
): Promise<Blob> {
  await getHealth();
  if (previewFallbackActive) return createSilentWavBlob();
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener("abort", onExternalAbort, { once: true });
  try {
    const res = await fetch(apiUrl("/api/speak"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ text, lang }),
      signal: controller.signal,
    });
    if (!res.ok) throw await parseError(res);
    return await res.blob();
  } finally {
    window.clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

export async function getDemoSms(mobile?: string): Promise<SmsNotificationView[]> {
  const query = mobile ? `?mobile=${encodeURIComponent(mobile)}` : "";
  const res = await fetch(apiUrl(`/api/demo/sms${query}`), { credentials: "include" });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as SmsNotificationView[];
}
