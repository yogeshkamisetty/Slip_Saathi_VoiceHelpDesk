import type {
  BankBranch,
  CustomerSession,
  FlowType,
  Lang,
  StaffSession,
  Ticket,
} from "./types";
import type {
  AuditChainVerificationResult,
  FdRecord,
  FormCode,
  FormDefinitionRecord,
  PageResult,
  PermissionRequestRecord,
} from "./data/types";
import {
  LocalApiError,
  localApproveTicket,
  localCancelTicket,
  localChangeStaffPassword,
  localCreateAdminStaff,
  localCreateTicket,
  localDecidePermissionRequest,
  localGetAuditLogs,
  localGetDemoSms,
  localGetFdRecords,
  localGetHealth,
  localGetLedgerEntries,
  localGetMetrics,
  localGetMyPermissionStatus,
  localGetStaffSession,
  localGetTickets,
  localListAdminStaff,
  localListBranches,
  localListForms,
  localListPermissionsForStaff,
  localListStaffAccounts,
  localLoginStaff,
  localLogoutStaff,
  localLookupCustomer,
  localLookupTicketByTokenOrQr,
  localPostMetrics,
  localReadPassbook,
  localRegisterCustomer,
  localResetStaffPassword,
  localSendOtp,
  localServeTicket,
  localSubmitPermissionRequest,
  localToggleAdminStaff,
  localVerifyAuditChain,
  localVerifyKycAccount,
  localVerifyOtp,
  runExpirySweep,
} from "./data/localApi";
import { resetLocalDemoData } from "./data/seed";

export type {
  AuditChainVerificationResult,
  FdRecord,
  FormCode,
  FormDefinitionRecord,
  PageResult,
  PermissionRequestRecord,
};
export { resetLocalDemoData, runExpirySweep };

export interface HealthResponse {
  ok: boolean;
  mode?: "local" | "remote";
  features: {
    passbook: boolean;
    cloudVoice: boolean;
  };
  demoSmsMode?: string;
}

export interface CreateTicketRequest {
  branchCode: string;
  type: FlowType | "help" | "cheque_deposit" | "cheque_book" | "nominee";
  helpCategory?: string;
  message?: string;
  maskedAccount?: string;
  rawAccountNumber?: string;
  name?: string;
  amount?: number;
  fdTenure?: string;
  newAddress?: string;
  accountId?: number;
  otpVerificationToken?: string;
  permissionRequestId?: string;
  lang: Lang;
}

export interface CreateTicketResponse {
  id: string;
  token: string;
  status?: string;
  priority?: string;
  panReminder?: boolean;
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
  prevHash?: string;
  entryHash?: string;
  createdAt: string;
}

export interface LedgerEntryView {
  id: number;
  entryGroupId?: string;
  accountId: number;
  debitCredit?: "DEBIT" | "CREDIT";
  contraAccount?: string;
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

function wrapLocal<T>(promise: Promise<T>): Promise<T> {
  return promise.catch((err) => {
    if (err instanceof LocalApiError) {
      throw new ApiHttpError(err.status, err.code, err.serverMessage);
    }
    throw err;
  });
}

export type DataMode = "local" | "remote";

export function getDataMode(): DataMode {
  const configured = (import.meta.env.VITE_DATA_MODE ?? "local").trim().toLowerCase();
  return configured === "remote" ? "remote" : "local";
}

export function isLocalMode(): boolean {
  return getDataMode() === "local";
}

type ModeListener = (isOfflinePreview: boolean) => void;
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

async function parseError(res: Response): Promise<ApiHttpError> {
  try {
    const payload = (await res.json()) as { error?: string; message?: string };
    return new ApiHttpError(res.status, payload?.error ?? `HTTP_${res.status}`, payload?.message);
  } catch {
    const fallbackMessage =
      res.status >= 500
        ? "Unable to reach the banking server. Switch to Local Demo Mode or check backend."
        : undefined;
    return new ApiHttpError(res.status, `HTTP_${res.status}`, fallbackMessage);
  }
}

export async function getHealth(): Promise<HealthResponse> {
  if (isLocalMode()) {
    setPreviewMode(false);
    return wrapLocal(localGetHealth());
  }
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
        return { ...data, mode: "remote" };
      } catch {
        setPreviewMode(true);
        return {
          ok: true,
          mode: "remote",
          features: { passbook: false, cloudVoice: false },
          demoSmsMode: "offline",
        };
      }
    })();
  }
  return healthProbePromise;
}

export async function listBranches(): Promise<BankBranch[]> {
  if (isLocalMode()) return wrapLocal(localListBranches());
  await getHealth();
  if (previewFallbackActive) return wrapLocal(localListBranches());
  const res = await fetch(apiUrl("/api/banks"), { credentials: "include" });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as BankBranch[];
}

export async function listForms(): Promise<FormDefinitionRecord[]> {
  return wrapLocal(localListForms());
}

export async function submitPermissionRequest(input: {
  formCode: FormCode;
  branchCode: string;
  accountId?: number;
  maskedAccount?: string;
  applicantName: string;
  mobileNumber?: string;
  requestedAmount?: number;
  purposeNote?: string;
  lang: Lang;
}): Promise<PermissionRequestRecord> {
  return wrapLocal(localSubmitPermissionRequest(input));
}

export async function getMyPermissionStatus(filter?: {
  requestId?: string;
  mobile?: string;
}): Promise<PermissionRequestRecord[]> {
  return wrapLocal(localGetMyPermissionStatus(filter));
}

export async function listPermissionsForStaff(params?: {
  status?: string;
  page?: number;
  size?: number;
}): Promise<PageResult<PermissionRequestRecord>> {
  return wrapLocal(localListPermissionsForStaff(params));
}

export async function decidePermissionRequest(
  id: string,
  approve: boolean,
  decisionReason?: string,
): Promise<PermissionRequestRecord> {
  return wrapLocal(localDecidePermissionRequest(id, approve, decisionReason));
}

export async function lookupCustomer(identifier: string): Promise<CustomerSession> {
  if (isLocalMode()) return wrapLocal(localLookupCustomer(identifier));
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
  if (isLocalMode()) return wrapLocal(localRegisterCustomer(input));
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
  if (isLocalMode()) return wrapLocal(localSendOtp(accountId, purpose));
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
  if (isLocalMode()) return wrapLocal(localVerifyOtp(challengeId, otp));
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
  if (isLocalMode()) return wrapLocal(localCreateTicket(input, idempotencyKey));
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

export async function lookupTicketByTokenOrQr(query: string): Promise<Ticket | null> {
  return wrapLocal(localLookupTicketByTokenOrQr(query));
}

// ── Auth ────────────────────────────────────────────────────────────────────

export async function loginStaff(username: string, password: string): Promise<StaffSession> {
  if (isLocalMode()) return wrapLocal(localLoginStaff(username, password));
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
  if (isLocalMode()) return localLogoutStaff();
  await fetch(apiUrl("/api/auth/logout"), { method: "POST", credentials: "include" });
}

export async function getStaffSession(): Promise<StaffSession | null> {
  if (isLocalMode()) return localGetStaffSession();
  try {
    const res = await fetch(apiUrl("/api/auth/me"), { method: "GET", credentials: "include" });
    if (!res.ok) return null;
    return (await res.json()) as StaffSession;
  } catch {
    return null;
  }
}

export async function changeStaffPassword(
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  return wrapLocal(localChangeStaffPassword(currentPassword, newPassword));
}

export async function resetStaffPassword(targetId: number, newPassword: string): Promise<void> {
  return wrapLocal(localResetStaffPassword(targetId, newPassword));
}

// ── Staff & Manager APIs ────────────────────────────────────────────────────

export async function getTickets(branch?: string): Promise<{ tickets: Ticket[] }> {
  if (isLocalMode()) {
    const { tickets } = await wrapLocal(localGetTickets(branch));
    return { tickets };
  }
  const query = branch ? `?branch=${encodeURIComponent(branch)}` : "";
  const res = await fetch(apiUrl(`/api/tickets${query}`), { method: "GET", credentials: "include" });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as { tickets: Ticket[] };
}

export async function getTicketsPaged(
  branch?: string,
  page: number = 0,
  size: number = 25,
): Promise<PageResult<Ticket>> {
  const { pageInfo } = await wrapLocal(localGetTickets(branch, page, size));
  return pageInfo;
}

export async function serveTicket(id: string): Promise<void> {
  if (isLocalMode()) {
    await wrapLocal(localServeTicket(id));
    return;
  }
  const res = await fetch(apiUrl(`/api/staff/tickets/${encodeURIComponent(id)}/serve`), {
    method: "POST",
    credentials: "include",
  });
  if (!res.ok) throw await parseError(res);
}

export async function cancelTicket(id: string, reason?: string): Promise<void> {
  await wrapLocal(localCancelTicket(id, reason));
}

export async function approveTicket(
  id: string,
  approve: boolean,
  remarks?: string,
): Promise<void> {
  if (isLocalMode()) {
    await wrapLocal(localApproveTicket(id, approve, remarks));
    return;
  }
  const res = await fetch(apiUrl(`/api/staff/tickets/${encodeURIComponent(id)}/approve`), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ approve, remarks }),
  });
  if (!res.ok) throw await parseError(res);
}

export async function listStaffAccounts(status?: string): Promise<AccountApplicationView[]> {
  if (isLocalMode()) return wrapLocal(localListStaffAccounts(status));
  const query = status ? `?status=${encodeURIComponent(status)}` : "";
  const res = await fetch(apiUrl(`/api/staff/accounts${query}`), {
    method: "GET",
    credentials: "include",
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as AccountApplicationView[];
}

export async function getAccounts(status?: string): Promise<AccountApplicationView[]> {
  return listStaffAccounts(status);
}

export async function verifyKycAccount(
  id: number,
  approve: boolean,
  remarks?: string,
): Promise<AccountApplicationView> {
  if (isLocalMode()) return wrapLocal(localVerifyKycAccount(id, approve, remarks));
  const res = await fetch(apiUrl(`/api/staff/accounts/${id}/verify`), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ approve, remarks }),
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as AccountApplicationView;
}

export async function verifyAccount(
  id: number,
  approve: boolean,
  remarks?: string,
): Promise<AccountApplicationView> {
  return verifyKycAccount(id, approve, remarks);
}

export async function getLedgerEntries(): Promise<LedgerEntryView[]> {
  if (isLocalMode()) {
    const { entries } = await wrapLocal(localGetLedgerEntries(0, 100));
    return entries;
  }
  const res = await fetch(apiUrl("/api/staff/ledger"), { credentials: "include" });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as LedgerEntryView[];
}

export async function getLedgerPaged(
  page: number = 0,
  size: number = 30,
): Promise<PageResult<LedgerEntryView>> {
  const { pageInfo } = await wrapLocal(localGetLedgerEntries(page, size));
  return pageInfo;
}

export async function getFdRecords(page: number = 0, size: number = 25): Promise<PageResult<FdRecord>> {
  return wrapLocal(localGetFdRecords(page, size));
}

export async function listAdminStaff(): Promise<StaffUserView[]> {
  if (isLocalMode()) {
    const { staff } = await wrapLocal(localListAdminStaff(0, 100));
    return staff;
  }
  const res = await fetch(apiUrl("/api/admin/staff"), { credentials: "include" });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as StaffUserView[];
}

export async function createAdminStaff(input: CreateStaffRequest): Promise<StaffUserView> {
  if (isLocalMode()) return wrapLocal(localCreateAdminStaff(input));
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
  if (isLocalMode()) return wrapLocal(localToggleAdminStaff(id));
  const res = await fetch(apiUrl(`/api/admin/staff/${id}/toggle`), {
    method: "PATCH",
    credentials: "include",
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as StaffUserView;
}

export async function getAuditLogs(): Promise<AuditLogView[]> {
  if (isLocalMode()) {
    const { logs } = await wrapLocal(localGetAuditLogs(0, 100));
    return logs;
  }
  const res = await fetch(apiUrl("/api/admin/audit-logs"), { credentials: "include" });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as AuditLogView[];
}

export async function getAuditLogsPaged(
  page: number = 0,
  size: number = 25,
): Promise<PageResult<AuditLogView>> {
  const { pageInfo } = await wrapLocal(localGetAuditLogs(page, size));
  return pageInfo;
}

export async function verifyAuditChain(): Promise<AuditChainVerificationResult> {
  return wrapLocal(localVerifyAuditChain());
}

export async function getMetrics(): Promise<MetricsSummaryResponse> {
  if (isLocalMode()) return wrapLocal(localGetMetrics());
  const res = await fetch(apiUrl("/api/metrics"), { method: "GET", credentials: "include" });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as MetricsSummaryResponse;
}

export async function postMetrics(input: MetricsEventRequest): Promise<void> {
  if (isLocalMode()) return wrapLocal(localPostMetrics(input));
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
  options?: { isSample?: boolean },
): Promise<PassbookScanResponse> {
  if (isLocalMode()) return wrapLocal(localReadPassbook(imageBase64, options));
  await getHealth();
  if (previewFallbackActive) return wrapLocal(localReadPassbook(imageBase64, { isSample: true }));
  const res = await fetch(apiUrl("/api/passbook"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ imageBase64, mimeType }),
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as PassbookScanResponse;
}

/**
 * Cloud TTS endpoint is intentionally unavailable in Local Demo Mode.
 * Pre-baked MP3 clips and browser speechSynthesis handle all offline/local voice output.
 */
export async function speak(
  text: string,
  lang: Lang,
  timeoutMs: number = 5_000,
  externalSignal?: AbortSignal,
): Promise<Blob> {
  if (isLocalMode()) {
    throw new ApiHttpError(
      503,
      "CLOUD_TTS_DISABLED",
      "Cloud TTS is disabled in Local Demo Mode. Using pre-baked MP3 clips and browser voices.",
    );
  }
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
  if (isLocalMode()) return wrapLocal(localGetDemoSms(mobile));
  const query = mobile ? `?mobile=${encodeURIComponent(mobile)}` : "";
  const res = await fetch(apiUrl(`/api/demo/sms${query}`), { credentials: "include" });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as SmsNotificationView[];
}
