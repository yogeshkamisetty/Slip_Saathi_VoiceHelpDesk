import {
  AUDIT_GENESIS_HASH,
  computeAuditEntryHash,
  constantTimeEqual,
  generateId,
  generateOtp6Digits,
  generateRandomHex,
  maskAccount,
  maskHolderName,
  maskMobile,
  normalizeDigits,
  normalizeMobile,
  redactLongDigitRuns,
  sha256Hex,
} from "./crypto";
import {
  clearStaffSessionToken,
  dbGet,
  dbGetAll,
  dbNextNumericId,
  dbPut,
  dbPutMany,
  dbReserveNumericIds,
  loadStaffSessionToken,
  onLocalDbReset,
  saveStaffSessionToken,
} from "./localDb";
import { emitLiveSync } from "./liveSync";
import { ensureLocalSeeded } from "./seed";
import { localDemoSmsGateway } from "./smsGateway";
import type {
  AuditChainVerificationResult,
  AuditLogRecord,
  BankAccountRecord,
  BankBranchRecord,
  DailyMetricRecord,
  FdRecord,
  FormCode,
  FormDefinitionRecord,
  LedgerEntryRecord,
  OtpChallengeRecord,
  PageResult,
  PermissionRequestRecord,
  SmsNotificationRecord,
  StaffSessionTokenRecord,
  StaffUserRecord,
  TicketRecord,
} from "./types";
import type {
  AccountApplicationView,
  AuditLogView,
  CreateStaffRequest,
  CreateTicketRequest,
  CreateTicketResponse,
  HealthResponse,
  LedgerEntryView,
  MetricsEventRequest,
  MetricsSummaryResponse,
  NewAccountRequest,
  NewAccountResponse,
  OtpSendResponse,
  OtpVerifyResponse,
  PassbookScanResponse,
  SmsNotificationView,
  StaffUserView,
} from "../api";
import type { BankBranch, CustomerSession, Lang, StaffSession, Ticket } from "../types";

const HIGH_VALUE_THRESHOLD = 50_000;
const DAILY_WITHDRAWAL_LIMIT = 100_000;
const OTP_EXPIRY_SECONDS = 300;
const OTP_MAX_ATTEMPTS = 5;
const OTP_COOLDOWN_SECONDS = 30;
const MAX_FAILED_LOGINS = 5;
const LOCKOUT_MINUTES = 15;
const PERMISSION_TTL_MS = 48 * 60 * 60 * 1000;
const TICKET_TTL_MS = 2 * 60 * 60 * 1000;
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

export class LocalApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    public readonly serverMessage?: string,
  ) {
    super(serverMessage || code);
    this.name = "ApiHttpError";
  }
}

function todayDayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function paginate<T>(items: T[], page: number = 0, size: number = 25): PageResult<T> {
  const safeSize = Math.max(1, Math.min(100, size));
  const safePage = Math.max(0, page);
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const start = safePage * safeSize;
  return {
    items: items.slice(start, start + safeSize),
    total,
    page: safePage,
    size: safeSize,
    totalPages,
  };
}

function canActorAccessZone(actor: StaffSession, zoneCode?: string): boolean {
  if (actor.role === "ADMIN" || actor.zoneCode === "ALL") return true;
  if (!zoneCode) return false;
  return actor.zoneCode.toUpperCase() === zoneCode.toUpperCase();
}

async function resolveBranchZone(branchCode: string): Promise<string> {
  const branch = await dbGet<BankBranchRecord>("branches", branchCode);
  return branch?.zoneCode ?? "OFFICE_1";
}

let cachedAuditTipHash: string | null = null;

async function getLatestAuditTipHash(): Promise<string> {
  if (cachedAuditTipHash) return cachedAuditTipHash;
  const rows = await dbGetAll<AuditLogRecord>("auditLogs");
  if (rows.length === 0) return AUDIT_GENESIS_HASH;
  let latest = rows[0];
  for (let i = 1; i < rows.length; i += 1) {
    if (rows[i].id > latest.id) latest = rows[i];
  }
  const tip = latest.entryHash || AUDIT_GENESIS_HASH;
  cachedAuditTipHash = tip;
  return tip;
}

async function logAudit(
  actorUsername: string,
  actorRole: string,
  action: string,
  targetType: string,
  targetId?: string,
  details?: string,
): Promise<void> {
  const [id, prevHash] = await Promise.all([
    dbNextNumericId("auditLogs"),
    getLatestAuditTipHash(),
  ]);
  const createdAt = new Date().toISOString();
  const base = {
    id,
    prevHash,
    actorUsername,
    actorRole,
    action,
    targetType,
    targetId,
    details,
    createdAt,
  };
  const entryHash = await computeAuditEntryHash(base);
  const entry: AuditLogRecord = { ...base, entryHash };
  await dbPut("auditLogs", entry);
  cachedAuditTipHash = entryHash;
}

export async function localVerifyAuditChain(): Promise<AuditChainVerificationResult> {
  await requireStaff(["ADMIN"]);
  const rows = (await dbGetAll<AuditLogRecord>("auditLogs")).sort((a, b) => a.id - b.id);
  if (rows.length === 0) {
    return { valid: true, checkedCount: 0, tipHash: AUDIT_GENESIS_HASH };
  }
  let expectedPrev = AUDIT_GENESIS_HASH;
  for (const row of rows) {
    if (!row.prevHash || !row.entryHash) {
      return {
        valid: false,
        checkedCount: rows.length,
        brokenAtId: row.id,
        reason: `Audit row #${row.id} is missing hash chain metadata.`,
      };
    }
    if (!constantTimeEqual(row.prevHash, expectedPrev)) {
      return {
        valid: false,
        checkedCount: rows.length,
        brokenAtId: row.id,
        reason: `Broken prevHash link at row #${row.id}.`,
      };
    }
    const recomputed = await computeAuditEntryHash({
      id: row.id,
      prevHash: row.prevHash,
      actorUsername: row.actorUsername,
      actorRole: row.actorRole,
      action: row.action,
      targetType: row.targetType,
      targetId: row.targetId,
      details: row.details,
      createdAt: row.createdAt,
    });
    if (!constantTimeEqual(row.entryHash, recomputed)) {
      return {
        valid: false,
        checkedCount: rows.length,
        brokenAtId: row.id,
        reason: `Content hash mismatch (possible tamper) at row #${row.id}.`,
      };
    }
    expectedPrev = row.entryHash;
  }
  return { valid: true, checkedCount: rows.length, tipHash: expectedPrev };
}

async function requireStaff(roles?: StaffSession["role"][]): Promise<StaffSession> {
  const session = await localGetStaffSession();
  if (!session) {
    throw new LocalApiError(401, "UNAUTHORIZED", "Staff login required.");
  }
  if (roles && !roles.includes(session.role)) {
    throw new LocalApiError(403, "FORBIDDEN", "Insufficient permissions for this action.");
  }
  return session;
}

function fdInterestRateForTenure(tenureCode: string): number {
  const lower = tenureCode.toLowerCase();
  if (lower.includes("6")) return 6.25;
  if (lower.includes("1")) return 6.8;
  if (lower.includes("2")) return 7.1;
  if (lower.includes("3")) return 7.25;
  if (lower.includes("5")) return 7.5;
  return 6.8;
}

function fdMonthsForTenure(tenureCode: string): number {
  const lower = tenureCode.toLowerCase();
  if (lower.includes("6")) return 6;
  if (lower.includes("1")) return 12;
  if (lower.includes("2")) return 24;
  if (lower.includes("3")) return 36;
  if (lower.includes("5")) return 60;
  return 12;
}

const EXPIRY_SWEEP_COOLDOWN_MS = 30_000;
let lastExpirySweepAt = 0;

onLocalDbReset(() => {
  lastExpirySweepAt = 0;
  cachedAuditTipHash = null;
});

/**
 * Automatic local expiry sweep marking overdue WAITING / PENDING_APPROVAL tickets
 * and overdue PERMISSION_APPROVED requests as EXPIRED.
 * Throttled to once every 30s on routine calls; passing an explicit `nowMs` always runs immediately.
 */
export async function runExpirySweep(nowMs?: number): Promise<{
  expiredTickets: number;
  expiredPermissions: number;
}> {
  const isExplicitNow = nowMs !== undefined;
  const currentMs = nowMs ?? Date.now();
  if (!isExplicitNow && lastExpirySweepAt > 0 && currentMs - lastExpirySweepAt < EXPIRY_SWEEP_COOLDOWN_MS) {
    return { expiredTickets: 0, expiredPermissions: 0 };
  }
  await ensureLocalSeeded();
  lastExpirySweepAt = currentMs;

  const [tickets, perms] = await Promise.all([
    dbGetAll<TicketRecord>("tickets"),
    dbGetAll<PermissionRequestRecord>("permissions"),
  ]);

  const expiredTicketRows: TicketRecord[] = [];
  for (const t of tickets) {
    if (
      (t.status === "WAITING" || t.status === "PENDING_APPROVAL" || t.status === "APPROVED") &&
      t.expiresAt &&
      Date.parse(t.expiresAt) <= currentMs
    ) {
      t.status = "EXPIRED";
      expiredTicketRows.push(t);
    }
  }

  const expiredPermRows: PermissionRequestRecord[] = [];
  for (const p of perms) {
    if (
      p.status === "PERMISSION_APPROVED" &&
      p.expiresAt &&
      Date.parse(p.expiresAt) <= currentMs
    ) {
      p.status = "EXPIRED";
      expiredPermRows.push(p);
    }
  }

  await Promise.all([
    dbPutMany("tickets", expiredTicketRows),
    dbPutMany("permissions", expiredPermRows),
  ]);

  return {
    expiredTickets: expiredTicketRows.length,
    expiredPermissions: expiredPermRows.length,
  };
}

function toTicketView(t: TicketRecord): Ticket {
  return {
    id: t.id,
    token: t.token,
    branchCode: t.branchCode,
    zoneCode: t.zoneCode,
    type:
      t.type === "cheque_deposit" || t.type === "cheque_book" || t.type === "nominee"
        ? "help"
        : t.type,
    priority: t.priority,
    helpCategory: t.helpCategory,
    message: t.message,
    maskedAccount: t.maskedAccount,
    name: t.name,
    amount: t.amount,
    fdTenure: t.fdTenure,
    newAddress: t.newAddress,
    panReminder: t.panReminder,
    permissionRequestId: t.permissionRequestId,
    lang: t.lang,
    createdAt: t.createdAt,
    status: t.status,
    otpVerified: t.otpVerified,
    approvedBy: t.approvedBy,
    approvedAt: t.approvedAt,
    servedBy: t.servedBy,
    servedAt: t.servedAt,
    cancelledBy: t.cancelledBy,
    cancelledAt: t.cancelledAt,
    handledBy: t.servedBy ?? t.approvedBy ?? t.cancelledBy ?? t.handledBy,
  };
}

function toAccountView(a: BankAccountRecord): AccountApplicationView {
  return {
    id: a.id,
    bankCode: a.bankCode,
    maskedAccount: maskAccount(a.accountNumber),
    maskedMobile: maskMobile(a.mobileNumber),
    holderName: a.holderName,
    accountType: a.accountType,
    kycIdType: a.kycIdType,
    kycIdLast4: a.kycIdLast4,
    address: a.address,
    balance: a.balance,
    status: a.status,
    kycStatus: a.kycStatus,
    verifiedBy: a.verifiedBy,
    createdAt: a.createdAt,
  };
}

function toStaffUserView(u: StaffUserRecord): StaffUserView {
  return {
    id: u.id,
    username: u.username,
    fullName: u.fullName,
    role: u.role,
    zoneCode: u.zoneCode,
    active: u.active,
    failedAttempts: u.failedAttempts,
    lockedUntil: u.lockedUntil,
  };
}

function toLedgerView(l: LedgerEntryRecord): LedgerEntryView {
  return {
    id: l.id,
    entryGroupId: l.entryGroupId,
    accountId: l.accountId,
    debitCredit: l.debitCredit,
    contraAccount: l.contraAccount,
    entryType: l.entryType,
    amount: l.amount,
    balanceBefore: l.balanceBefore,
    balanceAfter: l.balanceAfter,
    description: l.description,
    performedBy: l.performedBy,
    createdAt: l.createdAt,
  };
}

async function writeDoubleEntryPair(params: {
  accountId: number;
  ticketId?: string;
  contraAccount: LedgerEntryRecord["contraAccount"];
  primaryType: "CREDIT" | "DEBIT" | "FD_LOCK";
  contraType: "OPENING_CONTRA" | "VAULT_CONTRA" | "FD_CONTRA";
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  description: string;
  performedBy: string;
  createdAt: string;
}): Promise<string> {
  const groupId = generateId("LG");
  const firstId = await dbReserveNumericIds("ledger", 2);
  const primaryDc: "DEBIT" | "CREDIT" = params.primaryType === "CREDIT" ? "CREDIT" : "DEBIT";
  const contraDc: "DEBIT" | "CREDIT" = primaryDc === "CREDIT" ? "DEBIT" : "CREDIT";

  await dbPutMany<LedgerEntryRecord>("ledger", [
    {
      id: firstId,
      entryGroupId: groupId,
      accountId: params.accountId,
      ticketId: params.ticketId,
      debitCredit: primaryDc,
      contraAccount: params.contraAccount,
      entryType: params.primaryType,
      amount: params.amount,
      balanceBefore: params.balanceBefore,
      balanceAfter: params.balanceAfter,
      description: params.description,
      performedBy: params.performedBy,
      createdAt: params.createdAt,
    },
    {
      id: firstId + 1,
      entryGroupId: groupId,
      accountId: params.accountId,
      ticketId: params.ticketId,
      debitCredit: contraDc,
      contraAccount: params.contraAccount,
      entryType: params.contraType,
      amount: params.amount,
      balanceBefore: params.balanceBefore,
      balanceAfter: params.balanceAfter,
      description: `Contra leg (${params.contraAccount}): ${params.description}`,
      performedBy: params.performedBy,
      createdAt: params.createdAt,
    },
  ]);

  return groupId;
}

// ── Public Health, Branches, Forms ──────────────────────────────────────────

export async function localGetHealth(): Promise<HealthResponse> {
  await ensureLocalSeeded();
  await runExpirySweep();
  return {
    ok: true,
    mode: "local",
    features: { passbook: false, cloudVoice: false },
    demoSmsMode: "demo",
  };
}

export async function localListBranches(): Promise<BankBranch[]> {
  await ensureLocalSeeded();
  const rows = await dbGetAll<BankBranchRecord>("branches");
  return rows
    .filter((b) => b.active)
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((b) => ({
      code: b.code,
      name: b.name,
      branchName: b.branchName,
      city: b.city,
      ifscPrefix: b.ifscPrefix,
      zoneCode: b.zoneCode,
      accountLength: b.accountLength,
    }));
}

export async function localListForms(): Promise<FormDefinitionRecord[]> {
  await ensureLocalSeeded();
  const rows = await dbGetAll<FormDefinitionRecord>("forms");
  return rows.filter((f) => f.active);
}

// ── Customer Lookup & Onboarding ────────────────────────────────────────────

export async function localLookupCustomer(identifier: string): Promise<CustomerSession> {
  await ensureLocalSeeded();
  const cleanDigits = normalizeDigits(identifier);
  const mobileCandidate = normalizeMobile(identifier);
  const accounts = await dbGetAll<BankAccountRecord>("accounts");

  let found: BankAccountRecord | undefined;
  if (mobileCandidate.length === 10) {
    found = accounts.find((a) => normalizeMobile(a.mobileNumber) === mobileCandidate);
  }
  if (!found && cleanDigits.length >= 9 && cleanDigits.length <= 18) {
    found = accounts.find((a) => a.accountNumber === cleanDigits);
  }
  if (!found) {
    throw new LocalApiError(
      404,
      "NOT_FOUND",
      "No demo account found for that mobile or account number. Try 9848011223 or 123456784521.",
    );
  }
  const branch = await dbGet<BankBranchRecord>("branches", found.bankCode);
  return {
    accountId: found.id,
    bankCode: found.bankCode,
    bankName: branch?.name ?? "Grameen Sahakari Bank",
    branchName: branch?.branchName ?? found.bankCode,
    maskedAccount: maskAccount(found.accountNumber),
    maskedName: maskHolderName(found.holderName),
    maskedMobile: maskMobile(found.mobileNumber),
    status: found.status,
    kycStatus: found.kycStatus,
    preferredLang: found.preferredLang,
  };
}

export async function localRegisterCustomer(input: NewAccountRequest): Promise<NewAccountResponse> {
  await ensureLocalSeeded();
  const mobile = normalizeMobile(input.mobileNumber);
  if (!/^[6-9]\d{9}$/.test(mobile)) {
    throw new LocalApiError(400, "BAD_REQUEST", "Valid 10-digit Indian mobile number required.");
  }
  const accounts = await dbGetAll<BankAccountRecord>("accounts");
  if (accounts.some((a) => normalizeMobile(a.mobileNumber) === mobile)) {
    throw new LocalApiError(
      409,
      "DUPLICATE_MOBILE",
      "An account is already registered with this mobile number. Use Quick Lookup instead.",
    );
  }
  const branch = await dbGet<BankBranchRecord>("branches", input.bankCode.trim());
  if (!branch || !branch.active) {
    throw new LocalApiError(400, "BAD_REQUEST", "Selected branch does not exist.");
  }

  const prefix = branch.code === "GSB-0143" ? "12345679" : "12345678";
  let generated = "";
  for (let i = 0; i < 25; i += 1) {
    const suffix = String(1000 + Math.floor(Math.random() * 9000));
    const candidate = `${prefix}${suffix}`;
    if (!accounts.some((a) => a.accountNumber === candidate)) {
      generated = candidate;
      break;
    }
  }
  if (!generated) {
    throw new LocalApiError(500, "INTERNAL_ERROR", "Could not allocate demo account number.");
  }

  const id = await dbNextNumericId("accounts");
  const nowIso = new Date().toISOString();
  const account: BankAccountRecord = {
    id,
    bankCode: branch.code,
    accountNumber: generated,
    mobileNumber: mobile,
    holderName: input.holderName.trim().toUpperCase(),
    dateOfBirth: input.dateOfBirth?.trim() || undefined,
    address: input.address.trim().toUpperCase(),
    kycIdType: input.kycIdType,
    kycIdLast4: input.kycIdLast4.trim().toUpperCase(),
    accountType: input.accountType,
    balance: Math.max(0, Number(input.initialDeposit || 0)),
    dailyWithdrawn: 0,
    preferredLang: input.preferredLang ?? "te",
    status: "PENDING_VERIFICATION",
    kycStatus: "PENDING",
    createdAt: nowIso,
  };
  await dbPut("accounts", account);

  const maskedAcc = maskAccount(account.accountNumber);
  await logAudit(
    "KIOSK_USER",
    "CUSTOMER",
    "ACCOUNT_APPLIED",
    "ACCOUNT",
    String(id),
    `Branch=${branch.code}, Type=${account.accountType}`,
  );
  await localDemoSmsGateway.send({
    mobileNumber: mobile,
    category: "REGISTERED",
    message: `[Slip Saathi Demo] Application received for ${branch.name} (${branch.branchName}). Provisional A/C ${maskedAcc}. Awaiting Manager KYC review.`,
  });

  return {
    accountId: id,
    bankCode: branch.code,
    bankName: branch.name,
    branchName: branch.branchName,
    maskedAccount: maskedAcc,
    maskedMobile: maskMobile(mobile),
    status: account.status,
    kycStatus: account.kycStatus,
    message:
      "Local Demo Mode: Application queued to Manager & Sub-Manager for KYC verification. Check Local Demo SMS Inbox after approval.",
  };
}

// ── OTP (30s Cooldown, Salted SHA-256, 5 Max Attempts, Constant-Time Compare) ─

export async function localSendOtp(
  accountId: number,
  purpose: "WITHDRAW" | "FD" | "ADDRESS_CHANGE" | "ACCOUNT_LOGIN" | "BALANCE",
): Promise<OtpSendResponse> {
  await ensureLocalSeeded();
  const account = await dbGet<BankAccountRecord>("accounts", accountId);
  if (!account) {
    throw new LocalApiError(404, "NOT_FOUND", "Account not found.");
  }
  if (account.status !== "ACTIVE") {
    throw new LocalApiError(
      403,
      "ACCOUNT_NOT_ACTIVE",
      "Account must be KYC verified by Manager/Sub-Manager before OTP transactions.",
    );
  }

  const nowMs = Date.now();
  const existing = (await dbGetAll<OtpChallengeRecord>("otpChallenges"))
    .filter((c) => c.mobileNumber === account.mobileNumber)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  if (existing.length > 0) {
    const latest = existing[0];
    const sinceSec = (nowMs - Date.parse(latest.createdAt)) / 1000;
    if (sinceSec < OTP_COOLDOWN_SECONDS) {
      const waitSec = Math.ceil(OTP_COOLDOWN_SECONDS - sinceSec);
      throw new LocalApiError(
        429,
        "OTP_COOLDOWN",
        `Please wait ${waitSec}s before requesting another OTP.`,
      );
    }
  }

  const rawOtp = generateOtp6Digits();
  const salt = generateRandomHex(16);
  const otpHash = await sha256Hex(salt, rawOtp);
  const challengeId = generateId("OTP");

  const challenge: OtpChallengeRecord = {
    id: challengeId,
    mobileNumber: account.mobileNumber,
    accountId: account.id,
    purpose,
    salt,
    otpHash,
    attempts: 0,
    verified: false,
    consumed: false,
    createdAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + OTP_EXPIRY_SECONDS * 1000).toISOString(),
  };
  await dbPut("otpChallenges", challenge);

  await localDemoSmsGateway.send({
    mobileNumber: account.mobileNumber,
    category: "OTP",
    message: `[Slip Saathi LOCAL DEMO] OTP for ${purpose}: ${rawOtp}. Valid 5 minutes. Never share your OTP.`,
  });

  return {
    challengeId,
    maskedMobile: maskMobile(account.mobileNumber),
    expiresInSeconds: OTP_EXPIRY_SECONDS,
    purpose,
  };
}

export async function localVerifyOtp(
  challengeId: string,
  otp: string,
): Promise<OtpVerifyResponse> {
  await ensureLocalSeeded();
  const challenge = await dbGet<OtpChallengeRecord>("otpChallenges", challengeId);
  if (!challenge) {
    throw new LocalApiError(404, "OTP_INVALID", "OTP session not found.");
  }
  if (challenge.consumed) {
    throw new LocalApiError(400, "OTP_INVALID", "This OTP has already been used.");
  }
  const nowMs = Date.now();
  if (Date.parse(challenge.expiresAt) <= nowMs) {
    throw new LocalApiError(400, "OTP_EXPIRED", "OTP expired. Please request a new one.");
  }
  if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
    throw new LocalApiError(429, "OTP_LOCKED", "Too many wrong OTP attempts.");
  }

  const computed = await sha256Hex(challenge.salt, otp.trim());
  if (!constantTimeEqual(challenge.otpHash, computed)) {
    challenge.attempts += 1;
    await dbPut("otpChallenges", challenge);
    if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
      throw new LocalApiError(429, "OTP_LOCKED", "Maximum OTP attempts exceeded.");
    }
    throw new LocalApiError(
      400,
      "OTP_INVALID",
      `Incorrect OTP (${OTP_MAX_ATTEMPTS - challenge.attempts} attempts remaining).`,
    );
  }

  const verificationToken = generateRandomHex(24);
  challenge.verified = true;
  challenge.verificationToken = verificationToken;
  challenge.expiresAt = new Date(nowMs + 5 * 60 * 1000).toISOString();
  await dbPut("otpChallenges", challenge);

  const account = await dbGet<BankAccountRecord>("accounts", challenge.accountId);
  if (!account) {
    throw new LocalApiError(404, "NOT_FOUND", "Account not found.");
  }
  return {
    verified: true,
    verificationToken,
    availableBalance: account.balance,
    holderName: account.holderName,
    currentAddress: account.address,
  };
}

async function consumeOtpToken(token: string | undefined, expectedAccountId: number): Promise<void> {
  if (!token || !token.trim()) {
    throw new LocalApiError(
      403,
      "OTP_REQUIRED",
      "Mobile OTP verification is required for this transaction.",
    );
  }
  const all = await dbGetAll<OtpChallengeRecord>("otpChallenges");
  const challenge = all.find((c) => c.verificationToken === token.trim());
  if (!challenge) {
    throw new LocalApiError(403, "OTP_INVALID", "Invalid OTP verification token.");
  }
  if (!challenge.verified || challenge.consumed || Date.parse(challenge.expiresAt) <= Date.now()) {
    throw new LocalApiError(403, "OTP_EXPIRED", "OTP verification expired or already used.");
  }
  if (challenge.accountId !== expectedAccountId) {
    throw new LocalApiError(403, "OTP_INVALID", "OTP token does not match this account.");
  }
  challenge.consumed = true;
  await dbPut("otpChallenges", challenge);
}

// ── Two-Tier Permission Engine ──────────────────────────────────────────────

export async function localSubmitPermissionRequest(input: {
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
  await ensureLocalSeeded();
  const form = await dbGet<FormDefinitionRecord>("forms", input.formCode);
  if (!form || !form.active) {
    throw new LocalApiError(400, "BAD_REQUEST", "Invalid form type.");
  }
  if (form.tier === "DIRECT") {
    throw new LocalApiError(400, "BAD_REQUEST", "This form is DIRECT and needs no prior approval.");
  }
  const name = input.applicantName.trim().toUpperCase();
  if (name.length < 2) {
    throw new LocalApiError(400, "BAD_REQUEST", "Applicant name is required.");
  }
  const zoneCode = await resolveBranchZone(input.branchCode);
  const nowIso = new Date().toISOString();

  let resolvedAccountId = input.accountId;
  let maskedAcc = input.maskedAccount;
  let mobile = input.mobileNumber ? normalizeMobile(input.mobileNumber) : undefined;
  if (resolvedAccountId) {
    const acc = await dbGet<BankAccountRecord>("accounts", resolvedAccountId);
    if (acc) {
      maskedAcc = maskAccount(acc.accountNumber);
      mobile = acc.mobileNumber;
    }
  }

  const reqRecord: PermissionRequestRecord = {
    id: generateId("REQ"),
    formCode: input.formCode,
    branchCode: input.branchCode,
    zoneCode,
    accountId: resolvedAccountId,
    maskedAccount: maskedAcc,
    applicantName: name,
    mobileNumber: mobile,
    maskedMobile: mobile ? maskMobile(mobile) : undefined,
    requestedAmount: input.requestedAmount,
    purposeNote: redactLongDigitRuns(input.purposeNote?.trim()),
    lang: input.lang,
    status: "PERMISSION_PENDING",
    createdAt: nowIso,
  };
  await dbPut("permissions", reqRecord);
  emitLiveSync("permission");

  await logAudit(
    "CUSTOMER",
    "CUSTOMER",
    "PERMISSION_REQUESTED",
    "PERMISSION",
    reqRecord.id,
    `Form=${reqRecord.formCode}, Branch=${reqRecord.branchCode}, Amount=${reqRecord.requestedAmount ?? 0}`,
  );
  if (mobile) {
    await localDemoSmsGateway.send({
      mobileNumber: mobile,
      category: "PERMISSION",
      message: `[Slip Saathi Demo] Permission request ${reqRecord.id} for ${form.titleEn} sent to branch manager.`,
    });
  }
  return reqRecord;
}

export async function localGetMyPermissionStatus(
  filter?: { requestId?: string; mobile?: string },
): Promise<PermissionRequestRecord[]> {
  await ensureLocalSeeded();
  await runExpirySweep();
  const all = await dbGetAll<PermissionRequestRecord>("permissions");
  const sorted = all.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  if (filter?.requestId) {
    return sorted.filter((p) => p.id.toUpperCase() === filter.requestId!.trim().toUpperCase());
  }
  if (filter?.mobile) {
    const clean = normalizeMobile(filter.mobile);
    return sorted.filter((p) => p.mobileNumber && normalizeMobile(p.mobileNumber) === clean);
  }
  return sorted;
}

export async function localListPermissionsForStaff(
  params?: { status?: string; page?: number; size?: number },
): Promise<PageResult<PermissionRequestRecord>> {
  const actor = await requireStaff(["ADMIN", "SUB_MANAGER", "OFFICER"]);
  await runExpirySweep();
  const all = await dbGetAll<PermissionRequestRecord>("permissions");
  const filtered = all
    .filter((p) => canActorAccessZone(actor, p.zoneCode))
    .filter((p) => (!params?.status || params.status === "ALL" ? true : p.status === params.status))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return paginate(filtered, params?.page ?? 0, params?.size ?? 20);
}

export async function localDecidePermissionRequest(
  id: string,
  approve: boolean,
  decisionReason?: string,
): Promise<PermissionRequestRecord> {
  const actor = await requireStaff(["ADMIN", "SUB_MANAGER"]);
  const record = await dbGet<PermissionRequestRecord>("permissions", id);
  if (!record) {
    throw new LocalApiError(404, "NOT_FOUND", "Permission request not found.");
  }
  if (!canActorAccessZone(actor, record.zoneCode)) {
    throw new LocalApiError(403, "FORBIDDEN", "Permission request belongs to another branch.");
  }
  if (record.status !== "PERMISSION_PENDING") {
    throw new LocalApiError(
      409,
      "INVALID_STATUS",
      `Request cannot be decided from status ${record.status}.`,
    );
  }
  if (!approve && (!decisionReason || decisionReason.trim().length < 3)) {
    throw new LocalApiError(400, "REASON_REQUIRED", "A rejection reason is required.");
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  record.decidedBy = actor.username;
  record.decidedAt = nowIso;
  record.decisionReason = decisionReason?.trim() || (approve ? "Approved by branch authority" : "");

  if (approve) {
    record.status = "PERMISSION_APPROVED";
    record.approvedBy = actor.username;
    record.approvedAt = nowIso;
    record.approvalCode = generateId("APR");
    record.expiresAt = new Date(nowMs + PERMISSION_TTL_MS).toISOString();
  } else {
    record.status = "PERMISSION_REJECTED";
  }

  await dbPut("permissions", record);
  emitLiveSync("permission", approve);
  await logAudit(
    actor.username,
    actor.role,
    approve ? "PERMISSION_APPROVED" : "PERMISSION_REJECTED",
    "PERMISSION",
    record.id,
    record.decisionReason,
  );

  if (record.mobileNumber) {
    const smsText = approve
      ? `[Slip Saathi Demo] Approved! Request ${record.id} (${record.formCode}) unlocked with code ${record.approvalCode}. Valid 48 hours.`
      : `[Slip Saathi Demo] Request ${record.id} (${record.formCode}) rejected: ${record.decisionReason}`;
    await localDemoSmsGateway.send({
      mobileNumber: record.mobileNumber,
      category: "PERMISSION",
      message: smsText,
    });
  }
  return record;
}

// ── Ticket Creation (Enforces Two-Tier Permission Gate + Auto Account Link) ─

export async function localCreateTicket(
  input: CreateTicketRequest,
  idempotencyKey?: string,
): Promise<CreateTicketResponse> {
  await ensureLocalSeeded();
  await runExpirySweep();

  const [existingTickets, branch, allAccounts] = await Promise.all([
    dbGetAll<TicketRecord>("tickets"),
    dbGet<BankBranchRecord>("branches", input.branchCode.trim()),
    dbGetAll<BankAccountRecord>("accounts"),
  ]);
  if (idempotencyKey?.trim()) {
    const dup = existingTickets.find((t) => t.idempotencyKey === idempotencyKey.trim());
    if (dup) {
      return {
        id: dup.id,
        token: dup.token,
        status: dup.status,
        priority: dup.priority,
        panReminder: dup.panReminder,
      };
    }
  }

  if (!branch || !branch.active) {
    throw new LocalApiError(400, "BAD_REQUEST", "Selected branch does not exist.");
  }

  // Auto-resolve accountId if caller provided account digits manually or via lookup
  let linkedAccount: BankAccountRecord | undefined;
  if (input.accountId !== undefined) {
    linkedAccount = allAccounts.find((a) => a.id === input.accountId);
  } else if (input.rawAccountNumber) {
    const cleanRaw = normalizeDigits(input.rawAccountNumber);
    if (cleanRaw.length >= 9) {
      linkedAccount = allAccounts.find((a) => a.accountNumber === cleanRaw);
    }
  }
  if (linkedAccount && linkedAccount.status !== "ACTIVE") {
    throw new LocalApiError(
      403,
      "ACCOUNT_NOT_ACTIVE",
      "Account must be verified by Manager/Sub-Manager first.",
    );
  }

  const txType = input.type;
  const amount = Number(input.amount ?? 0);
  const isHighWithdraw = txType === "withdraw" && amount > HIGH_VALUE_THRESHOLD;
  const requiresTier2 =
    isHighWithdraw ||
    txType === "fd" ||
    txType === "address" ||
    txType === "cheque_book" ||
    txType === "nominee";

  let usedPermission: PermissionRequestRecord | undefined;
  if (requiresTier2) {
    if (!input.permissionRequestId) {
      throw new LocalApiError(
        403,
        "PERMISSION_REQUIRED",
        `This form (${isHighWithdraw ? "High-Value Withdrawal > ₹50,000" : txType.toUpperCase()}) requires prior Bank Manager / Sub-Manager permission.`,
      );
    }
    const perm = await dbGet<PermissionRequestRecord>("permissions", input.permissionRequestId);
    if (!perm || perm.status !== "PERMISSION_APPROVED") {
      throw new LocalApiError(
        403,
        "PERMISSION_NOT_APPROVED",
        "Permission request is not approved or has already been used.",
      );
    }
    if (perm.expiresAt && Date.parse(perm.expiresAt) <= Date.now()) {
      perm.status = "EXPIRED";
      await dbPut("permissions", perm);
      throw new LocalApiError(403, "PERMISSION_EXPIRED", "Approved permission has expired.");
    }
    const expectedFormCode: FormCode = isHighWithdraw ? "withdraw_high" : (txType as FormCode);
    if (perm.formCode !== expectedFormCode) {
      throw new LocalApiError(
        403,
        "PERMISSION_MISMATCH",
        `Permission is for ${perm.formCode}, not ${expectedFormCode}.`,
      );
    }
    usedPermission = perm;
  }

  let otpVerified = false;
  if (linkedAccount && (txType === "withdraw" || txType === "fd" || txType === "address")) {
    await consumeOtpToken(input.otpVerificationToken, linkedAccount.id);
    otpVerified = true;
  }

  const today = todayDayKey();
  if (linkedAccount && (txType === "withdraw" || txType === "fd")) {
    if (amount <= 0) {
      throw new LocalApiError(400, "BAD_REQUEST", "Amount must be greater than zero.");
    }
    if (linkedAccount.balance < amount) {
      throw new LocalApiError(
        400,
        "INSUFFICIENT_FUNDS",
        `Insufficient balance (Available: ₹${linkedAccount.balance.toLocaleString("en-IN")}).`,
      );
    }
    if (txType === "withdraw") {
      const todayWithdrawn =
        linkedAccount.dailyWithdrawnDate === today ? linkedAccount.dailyWithdrawn : 0;
      if (todayWithdrawn + amount > DAILY_WITHDRAWAL_LIMIT) {
        throw new LocalApiError(
          400,
          "DAILY_LIMIT_EXCEEDED",
          `Daily withdrawal limit (₹${DAILY_WITHDRAWAL_LIMIT.toLocaleString("en-IN")}) exceeded.`,
        );
      }
    }
  }

  const panReminder = txType === "deposit" && amount >= HIGH_VALUE_THRESHOLD;
  const todaysCount = existingTickets.filter((t) => t.tokenDay === today).length;
  const token = `A-${String(todaysCount + 1).padStart(3, "0")}`;
  const priority: TicketRecord["priority"] =
    txType === "withdraw" ? (isHighWithdraw ? "HIGH" : "MEDIUM") : txType === "fd" || txType === "address" ? "MEDIUM" : "STANDARD";
  const initialStatus: TicketRecord["status"] = isHighWithdraw && !usedPermission?.approvedBy
    ? "PENDING_APPROVAL"
    : isHighWithdraw
      ? "APPROVED"
      : "WAITING";

  const nowMs = Date.now();
  const ticket: TicketRecord = {
    id: generateId("TKT"),
    token,
    tokenDay: today,
    branchCode: branch.code,
    zoneCode: branch.zoneCode,
    type: txType,
    priority,
    helpCategory: input.helpCategory,
    message: redactLongDigitRuns(input.message),
    accountId: linkedAccount?.id,
    maskedAccount: linkedAccount ? maskAccount(linkedAccount.accountNumber) : input.maskedAccount,
    name: linkedAccount ? linkedAccount.holderName : input.name,
    amount: input.amount,
    fdTenure: input.fdTenure,
    newAddress: input.newAddress?.trim().toUpperCase(),
    panReminder,
    permissionRequestId: usedPermission?.id,
    lang: input.lang,
    status: initialStatus,
    otpVerified,
    idempotencyKey: idempotencyKey?.trim(),
    approvedBy: usedPermission?.approvedBy,
    approvedAt: usedPermission?.approvedAt,
    createdAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + TICKET_TTL_MS).toISOString(),
  };

  await dbPut("tickets", ticket);
  emitLiveSync("ticket");

  if (usedPermission) {
    usedPermission.status = "FORM_FILLED";
    usedPermission.consumedTicketId = ticket.id;
    await dbPut("permissions", usedPermission);
  }

  return {
    id: ticket.id,
    token: ticket.token,
    status: ticket.status,
    priority: ticket.priority,
    panReminder,
  };
}

export async function localLookupTicketByTokenOrQr(query: string): Promise<Ticket | null> {
  const actor = await requireStaff(["ADMIN", "SUB_MANAGER", "OFFICER"]);
  const raw = query.trim().toUpperCase();
  const normalized = raw.replace(/^SLIPSAATHI:T:/, "").replace(/^SLIPSAATHI:P:/, "");
  const tickets = await dbGetAll<TicketRecord>("tickets");
  const found = tickets.find(
    (t) =>
      canActorAccessZone(actor, t.zoneCode) &&
      (t.token.toUpperCase() === normalized ||
        t.id.toUpperCase() === normalized ||
        (t.permissionRequestId ?? "").toUpperCase() === normalized),
  );
  return found ? toTicketView(found) : null;
}

// ── Staff Auth (Salted SHA-256 + Lockout + Password Change/Reset) ───────────

export async function localLoginStaff(username: string, password: string): Promise<StaffSession> {
  await ensureLocalSeeded();
  const cleanUser = username.trim();
  const users = await dbGetAll<StaffUserRecord>("staffUsers");
  const user = users.find((u) => u.username === cleanUser);
  if (!user) {
    throw new LocalApiError(401, "UNAUTHORIZED", "Invalid username or password.");
  }
  if (!user.active) {
    throw new LocalApiError(403, "ACCOUNT_DISABLED", "This staff account is deactivated.");
  }
  const nowMs = Date.now();
  if (user.lockedUntil && Date.parse(user.lockedUntil) > nowMs) {
    throw new LocalApiError(423, "ACCOUNT_LOCKED", "Account temporarily locked. Try again later.");
  }

  const computedHash = await sha256Hex(user.passwordSalt, password);
  if (!constantTimeEqual(user.passwordHash, computedHash)) {
    user.failedAttempts += 1;
    if (user.failedAttempts >= MAX_FAILED_LOGINS) {
      user.lockedUntil = new Date(nowMs + LOCKOUT_MINUTES * 60 * 1000).toISOString();
    }
    await dbPut("staffUsers", user);
    await logAudit(cleanUser, user.role, "LOGIN_FAILED", "STAFF", cleanUser, `Attempts=${user.failedAttempts}`);
    throw new LocalApiError(401, "UNAUTHORIZED", "Invalid username or password.");
  }

  user.failedAttempts = 0;
  user.lockedUntil = undefined;
  await dbPut("staffUsers", user);

  const tokenRecord: StaffSessionTokenRecord = {
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    zoneCode: user.zoneCode,
    issuedAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + SESSION_TTL_MS).toISOString(),
  };
  saveStaffSessionToken(tokenRecord);
  await logAudit(user.username, user.role, "LOGIN_SUCCESS", "STAFF", user.username, `Zone=${user.zoneCode}`);

  return {
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    zoneCode: user.zoneCode,
  };
}

export async function localLogoutStaff(): Promise<void> {
  clearStaffSessionToken();
}

export async function localGetStaffSession(): Promise<StaffSession | null> {
  await ensureLocalSeeded();
  const token = loadStaffSessionToken<StaffSessionTokenRecord>();
  if (!token) return null;
  if (Date.parse(token.expiresAt) <= Date.now()) {
    clearStaffSessionToken();
    return null;
  }
  return {
    username: token.username,
    fullName: token.fullName,
    role: token.role,
    zoneCode: token.zoneCode,
  };
}

export async function localChangeStaffPassword(
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const session = await requireStaff();
  if (newPassword.trim().length < 8) {
    throw new LocalApiError(400, "BAD_REQUEST", "New password must be at least 8 characters.");
  }
  const users = await dbGetAll<StaffUserRecord>("staffUsers");
  const user = users.find((u) => u.username === session.username);
  if (!user) throw new LocalApiError(404, "NOT_FOUND", "Staff account not found.");

  const currentHash = await sha256Hex(user.passwordSalt, currentPassword);
  if (!constantTimeEqual(user.passwordHash, currentHash)) {
    throw new LocalApiError(401, "UNAUTHORIZED", "Current password is incorrect.");
  }
  const nextSalt = generateRandomHex(16);
  user.passwordSalt = nextSalt;
  user.passwordHash = await sha256Hex(nextSalt, newPassword);
  await dbPut("staffUsers", user);
  await logAudit(session.username, session.role, "PASSWORD_CHANGED", "STAFF", session.username);
}

export async function localResetStaffPassword(targetId: number, newPassword: string): Promise<void> {
  const admin = await requireStaff(["ADMIN"]);
  if (newPassword.trim().length < 8) {
    throw new LocalApiError(400, "BAD_REQUEST", "Password must be at least 8 characters.");
  }
  const target = await dbGet<StaffUserRecord>("staffUsers", targetId);
  if (!target) throw new LocalApiError(404, "NOT_FOUND", "Staff account not found.");

  const nextSalt = generateRandomHex(16);
  target.passwordSalt = nextSalt;
  target.passwordHash = await sha256Hex(nextSalt, newPassword);
  target.failedAttempts = 0;
  target.lockedUntil = undefined;
  await dbPut("staffUsers", target);
  await logAudit(admin.username, admin.role, "PASSWORD_RESET", "STAFF", target.username);
}

// ── Staff Queue, Maker-Checker Settlement, KYC Guard, Double-Entry Ledger ──

export async function localGetTickets(
  branch?: string,
  page: number = 0,
  size: number = 100,
): Promise<{ tickets: Ticket[]; pageInfo: PageResult<Ticket> }> {
  const actor = await requireStaff(["ADMIN", "SUB_MANAGER", "OFFICER"]);
  await runExpirySweep();
  const priorityRank = { HIGH: 0, MEDIUM: 1, STANDARD: 2 };
  const all = await dbGetAll<TicketRecord>("tickets");
  const filtered = all
    .filter((t) => canActorAccessZone(actor, t.zoneCode))
    .filter((t) => (!branch ? true : t.branchCode === branch))
    .sort((a, b) => {
      const pa = priorityRank[a.priority] ?? 2;
      const pb = priorityRank[b.priority] ?? 2;
      if (pa !== pb) return pa - pb;
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    })
    .map(toTicketView);
  const pageInfo = paginate(filtered, page, size);
  return { tickets: pageInfo.items, pageInfo };
}

export async function localApproveTicket(
  id: string,
  approve: boolean,
  remarks?: string,
): Promise<Ticket> {
  const actor = await requireStaff(["ADMIN", "SUB_MANAGER"]);
  const ticket = await dbGet<TicketRecord>("tickets", id);
  if (!ticket) throw new LocalApiError(404, "NOT_FOUND", "Ticket not found.");
  if (!canActorAccessZone(actor, ticket.zoneCode)) {
    throw new LocalApiError(403, "FORBIDDEN", "Ticket belongs to another sub-office.");
  }
  if (ticket.status !== "PENDING_APPROVAL") {
    throw new LocalApiError(400, "BAD_REQUEST", "Ticket is not awaiting approval.");
  }
  const nowIso = new Date().toISOString();
  ticket.status = approve ? "APPROVED" : "REJECTED";
  ticket.approvedBy = actor.username;
  ticket.approvedAt = nowIso;
  ticket.handledBy = actor.username;
  await dbPut("tickets", ticket);
  await logAudit(
    actor.username,
    actor.role,
    approve ? "TX_APPROVED" : "TX_REJECTED",
    "TICKET",
    ticket.token,
    remarks || ticket.type,
  );
  return toTicketView(ticket);
}

export async function localCancelTicket(id: string, reason?: string): Promise<Ticket> {
  const actor = await requireStaff(["ADMIN", "SUB_MANAGER", "OFFICER"]);
  const ticket = await dbGet<TicketRecord>("tickets", id);
  if (!ticket) throw new LocalApiError(404, "NOT_FOUND", "Ticket not found.");
  if (!canActorAccessZone(actor, ticket.zoneCode)) {
    throw new LocalApiError(403, "FORBIDDEN", "Ticket belongs to another sub-office.");
  }
  if (ticket.status === "SERVED" || ticket.status === "CANCELLED") {
    throw new LocalApiError(409, "INVALID_STATUS", `Cannot cancel ticket in status ${ticket.status}.`);
  }
  const nowIso = new Date().toISOString();
  ticket.status = "CANCELLED";
  ticket.cancelledBy = actor.username;
  ticket.cancelledAt = nowIso;
  ticket.handledBy = actor.username;
  await dbPut("tickets", ticket);
  emitLiveSync("ticket");
  await logAudit(actor.username, actor.role, "TICKET_CANCELLED", "TICKET", ticket.token, reason);
  return toTicketView(ticket);
}

export async function localServeTicket(id: string): Promise<Ticket> {
  const actor = await requireStaff(["ADMIN", "SUB_MANAGER", "OFFICER"]);
  await runExpirySweep();
  const ticket = await dbGet<TicketRecord>("tickets", id);
  if (!ticket) throw new LocalApiError(404, "NOT_FOUND", "Ticket not found.");
  if (!canActorAccessZone(actor, ticket.zoneCode)) {
    throw new LocalApiError(403, "FORBIDDEN", "Ticket belongs to another sub-office.");
  }
  if (ticket.status === "SERVED") return toTicketView(ticket);
  if (ticket.status === "PENDING_APPROVAL") {
    throw new LocalApiError(
      403,
      "FORBIDDEN",
      "High-value ticket must be approved by Manager/Sub-Manager first.",
    );
  }
  if (ticket.status !== "WAITING" && ticket.status !== "APPROVED") {
    throw new LocalApiError(
      400,
      "INVALID_TICKET_STATUS",
      `Ticket cannot be served in status ${ticket.status}.`,
    );
  }

  // TRUE MAKER-CHECKER ENFORCEMENT: approver cannot also settle/pay out the same ticket!
  if (ticket.approvedBy && ticket.approvedBy === actor.username) {
    throw new LocalApiError(
      403,
      "MAKER_CHECKER_VIOLATION",
      "Maker-Checker policy: the approver cannot also settle/pay out this ticket. Ask another officer or manager.",
    );
  }

  const nowIso = new Date().toISOString();
  const today = todayDayKey();

  if (ticket.accountId !== undefined && (ticket.amount ?? 0) > 0) {
    const account = await dbGet<BankAccountRecord>("accounts", ticket.accountId);
    if (!account) throw new LocalApiError(404, "NOT_FOUND", "Linked account not found.");

    const before = account.balance;
    const amt = Number(ticket.amount);

    if (ticket.type === "deposit") {
      const after = before + amt;
      account.balance = after;
      await dbPut("accounts", account);
      await writeDoubleEntryPair({
        accountId: account.id,
        ticketId: ticket.id,
        contraAccount: "BRANCH_CASH_VAULT",
        primaryType: "CREDIT",
        contraType: "VAULT_CONTRA",
        amount: amt,
        balanceBefore: before,
        balanceAfter: after,
        description: `Cash deposit slip ${ticket.token}`,
        performedBy: actor.username,
        createdAt: nowIso,
      });
      await localDemoSmsGateway.send({
        mobileNumber: account.mobileNumber,
        category: "TX_ALERT",
        message: `[Slip Saathi Demo] Deposited ₹${amt.toLocaleString("en-IN")} to ${maskAccount(account.accountNumber)}. Bal: ₹${after.toLocaleString("en-IN")}.`,
      });
    } else if (ticket.type === "withdraw" || ticket.type === "fd") {
      if (before < amt) {
        throw new LocalApiError(400, "INSUFFICIENT_FUNDS", "Insufficient balance at payout.");
      }
      if (ticket.type === "withdraw") {
        const withdrawnToday = account.dailyWithdrawnDate === today ? account.dailyWithdrawn : 0;
        if (withdrawnToday + amt > DAILY_WITHDRAWAL_LIMIT) {
          throw new LocalApiError(400, "DAILY_LIMIT_EXCEEDED", "Daily withdrawal limit exceeded.");
        }
        account.dailyWithdrawnDate = today;
        account.dailyWithdrawn = withdrawnToday + amt;
      }
      const after = before - amt;
      account.balance = after;
      await dbPut("accounts", account);

      await writeDoubleEntryPair({
        accountId: account.id,
        ticketId: ticket.id,
        contraAccount: ticket.type === "fd" ? "FD_LIABILITY" : "BRANCH_CASH_VAULT",
        primaryType: ticket.type === "fd" ? "FD_LOCK" : "DEBIT",
        contraType: ticket.type === "fd" ? "FD_CONTRA" : "VAULT_CONTRA",
        amount: amt,
        balanceBefore: before,
        balanceAfter: after,
        description:
          ticket.type === "fd"
            ? `Fixed Deposit (${ticket.fdTenure || "1 Year"}) ${ticket.token}`
            : `Cash withdrawal ${ticket.token}`,
        performedBy: actor.username,
        createdAt: nowIso,
      });

      if (ticket.type === "fd") {
        const tenure = ticket.fdTenure || "1 Year";
        const rate = fdInterestRateForTenure(tenure);
        const months = fdMonthsForTenure(tenure);
        const maturityDate = new Date(Date.now() + months * 30 * 24 * 60 * 60 * 1000)
          .toISOString()
          .slice(0, 10);
        const maturityAmount = Math.round(amt * Math.pow(1 + rate / 100, months / 12));
        const fd: FdRecord = {
          id: generateId("FD"),
          accountId: account.id,
          ticketId: ticket.id,
          token: ticket.token,
          branchCode: ticket.branchCode,
          holderName: account.holderName,
          maskedAccount: maskAccount(account.accountNumber),
          principal: amt,
          tenureCode: tenure,
          interestRate: rate,
          maturityAmount,
          maturityDate,
          status: "ACTIVE",
          createdBy: actor.username,
          createdAt: nowIso,
        };
        await dbPut("fdRecords", fd);
      }

      await localDemoSmsGateway.send({
        mobileNumber: account.mobileNumber,
        category: "TX_ALERT",
        message: `[Slip Saathi Demo] ${ticket.type === "fd" ? "FD Booked" : "Withdrawn"} ₹${amt.toLocaleString("en-IN")} from ${maskAccount(account.accountNumber)}. Bal: ₹${after.toLocaleString("en-IN")}.`,
      });
    }
  }

  if (ticket.type === "address" && ticket.accountId !== undefined && ticket.newAddress) {
    const account = await dbGet<BankAccountRecord>("accounts", ticket.accountId);
    if (account) {
      account.address = ticket.newAddress.trim().toUpperCase();
      await dbPut("accounts", account);
      await logAudit(
        actor.username,
        actor.role,
        "ADDRESS_UPDATED",
        "ACCOUNT",
        String(account.id),
        `Ticket ${ticket.token}`,
      );
    }
  }

  ticket.status = "SERVED";
  ticket.servedBy = actor.username;
  ticket.servedAt = nowIso;
  ticket.handledBy = actor.username;
  await dbPut("tickets", ticket);
  emitLiveSync("ticket");

  await logAudit(actor.username, actor.role, "TICKET_SERVED", "TICKET", ticket.token, `Type=${ticket.type}`);
  return toTicketView(ticket);
}

export async function localListStaffAccounts(status?: string): Promise<AccountApplicationView[]> {
  const actor = await requireStaff(["ADMIN", "SUB_MANAGER", "OFFICER"]);
  const [accounts, branches] = await Promise.all([
    dbGetAll<BankAccountRecord>("accounts"),
    dbGetAll<BankBranchRecord>("branches"),
  ]);
  const zoneByBranch = new Map(branches.map((b) => [b.code, b.zoneCode]));
  return accounts
    .filter((a) => canActorAccessZone(actor, zoneByBranch.get(a.bankCode)))
    .filter((a) => (!status ? true : a.status === status))
    .sort((a, b) => a.id - b.id)
    .map(toAccountView);
}

export async function localVerifyKycAccount(
  id: number,
  approve: boolean,
  remarks?: string,
): Promise<AccountApplicationView> {
  const actor = await requireStaff(["ADMIN", "SUB_MANAGER"]);
  const account = await dbGet<BankAccountRecord>("accounts", id);
  if (!account) throw new LocalApiError(404, "NOT_FOUND", "Account not found.");

  const zoneCode = await resolveBranchZone(account.bankCode);
  if (!canActorAccessZone(actor, zoneCode)) {
    throw new LocalApiError(403, "FORBIDDEN", "This application belongs to another Sub-Office.");
  }

  // DUPLICATE KYC OPENING-BALANCE CREDIT FIX: reject repeat verify/reject calls with 409 CONFLICT
  if (
    account.status === "ACTIVE" ||
    account.kycStatus === "VERIFIED" ||
    account.status === "REJECTED"
  ) {
    throw new LocalApiError(
      409,
      "KYC_ALREADY_DECIDED",
      `KYC has already been finalized (${account.status} / ${account.kycStatus}). Duplicate credit prevented.`,
    );
  }

  const branch = await dbGet<BankBranchRecord>("branches", account.bankCode);
  const nowIso = new Date().toISOString();
  account.verifiedBy = actor.username;
  account.verifiedAt = nowIso;

  if (approve) {
    account.status = "ACTIVE";
    account.kycStatus = "VERIFIED";
    await dbPut("accounts", account);
    emitLiveSync("account", true);

    if (account.balance > 0) {
      await writeDoubleEntryPair({
        accountId: account.id,
        contraAccount: "CUSTOMER_OPENING",
        primaryType: "CREDIT",
        contraType: "OPENING_CONTRA",
        amount: account.balance,
        balanceBefore: 0,
        balanceAfter: account.balance,
        description: "Initial KYC-verified opening deposit",
        performedBy: actor.username,
        createdAt: nowIso,
      });
    }
    await logAudit(
      actor.username,
      actor.role,
      "KYC_VERIFIED",
      "ACCOUNT",
      String(account.id),
      maskAccount(account.accountNumber),
    );
    await localDemoSmsGateway.send({
      mobileNumber: account.mobileNumber,
      category: "KYC_VERIFIED",
      message: `[Slip Saathi Demo] KYC verified! Account ${maskAccount(account.accountNumber)} at ${branch?.branchName ?? account.bankCode} is now ACTIVE.`,
    });
  } else {
    account.status = "REJECTED";
    account.kycStatus = "REJECTED";
    await dbPut("accounts", account);
    emitLiveSync("account", false);
    await logAudit(
      actor.username,
      actor.role,
      "KYC_REJECTED",
      "ACCOUNT",
      String(account.id),
      remarks || "Document mismatch",
    );
    await localDemoSmsGateway.send({
      mobileNumber: account.mobileNumber,
      category: "KYC_REJECTED",
      message: `[Slip Saathi Demo] KYC application declined: ${remarks || "Document mismatch"}. Visit ${branch?.branchName ?? account.bankCode}.`,
    });
  }

  return toAccountView(account);
}

export async function localGetLedgerEntries(
  page: number = 0,
  size: number = 50,
): Promise<{ entries: LedgerEntryView[]; pageInfo: PageResult<LedgerEntryView> }> {
  const actor = await requireStaff(["ADMIN", "SUB_MANAGER"]);
  const [entries, accounts, branches] = await Promise.all([
    dbGetAll<LedgerEntryRecord>("ledger"),
    dbGetAll<BankAccountRecord>("accounts"),
    dbGetAll<BankBranchRecord>("branches"),
  ]);
  const zoneByBranch = new Map(branches.map((b) => [b.code, b.zoneCode]));
  const zoneByAccountId = new Map(accounts.map((a) => [a.id, zoneByBranch.get(a.bankCode)]));

  const filtered = entries
    .filter((l) => canActorAccessZone(actor, zoneByAccountId.get(l.accountId)))
    .sort((a, b) => b.id - a.id)
    .map(toLedgerView);
  const pageInfo = paginate(filtered, page, size);
  return { entries: pageInfo.items, pageInfo };
}

export async function localGetFdRecords(
  page: number = 0,
  size: number = 50,
): Promise<PageResult<FdRecord>> {
  const actor = await requireStaff(["ADMIN", "SUB_MANAGER", "OFFICER"]);
  const [all, branches] = await Promise.all([
    dbGetAll<FdRecord>("fdRecords"),
    dbGetAll<BankBranchRecord>("branches"),
  ]);
  const zoneByBranch = new Map(branches.map((b) => [b.code, b.zoneCode]));
  const filtered = all
    .filter((fd) => canActorAccessZone(actor, zoneByBranch.get(fd.branchCode)))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return paginate(filtered, page, size);
}

export async function localListAdminStaff(
  page: number = 0,
  size: number = 50,
): Promise<{ staff: StaffUserView[]; pageInfo: PageResult<StaffUserView> }> {
  await requireStaff(["ADMIN"]);
  const users = (await dbGetAll<StaffUserRecord>("staffUsers"))
    .sort((a, b) => a.id - b.id)
    .map(toStaffUserView);
  const pageInfo = paginate(users, page, size);
  return { staff: pageInfo.items, pageInfo };
}

export async function localCreateAdminStaff(input: CreateStaffRequest): Promise<StaffUserView> {
  const admin = await requireStaff(["ADMIN"]);
  const username = input.username.trim();
  const users = await dbGetAll<StaffUserRecord>("staffUsers");
  if (users.some((u) => u.username === username)) {
    throw new LocalApiError(409, "DUPLICATE_USERNAME", "Username already exists.");
  }
  if (input.password.length < 8) {
    throw new LocalApiError(400, "BAD_REQUEST", "Password must be at least 8 characters.");
  }
  const id = await dbNextNumericId("staffUsers");
  const salt = generateRandomHex(16);
  const hash = await sha256Hex(salt, input.password);
  const record: StaffUserRecord = {
    id,
    username,
    fullName: input.fullName.trim(),
    role: input.role,
    zoneCode: input.zoneCode,
    passwordSalt: salt,
    passwordHash: hash,
    active: true,
    failedAttempts: 0,
    createdAt: new Date().toISOString(),
  };
  await dbPut("staffUsers", record);
  await logAudit(admin.username, admin.role, "STAFF_CREATED", "STAFF", username, `Role=${input.role}, Zone=${input.zoneCode}`);
  return toStaffUserView(record);
}

export async function localToggleAdminStaff(id: number): Promise<StaffUserView> {
  const admin = await requireStaff(["ADMIN"]);
  const target = await dbGet<StaffUserRecord>("staffUsers", id);
  if (!target) throw new LocalApiError(404, "NOT_FOUND", "Staff account not found.");
  if (target.username === admin.username) {
    throw new LocalApiError(400, "BAD_REQUEST", "Manager cannot deactivate own account.");
  }
  target.active = !target.active;
  if (target.active) {
    target.failedAttempts = 0;
    target.lockedUntil = undefined;
  }
  await dbPut("staffUsers", target);
  await logAudit(
    admin.username,
    admin.role,
    target.active ? "STAFF_ENABLED" : "STAFF_DISABLED",
    "STAFF",
    target.username,
  );
  return toStaffUserView(target);
}

export async function localGetAuditLogs(
  page: number = 0,
  size: number = 50,
): Promise<{ logs: AuditLogView[]; pageInfo: PageResult<AuditLogView> }> {
  await requireStaff(["ADMIN"]);
  const all = (await dbGetAll<AuditLogRecord>("auditLogs")).sort((a, b) => b.id - a.id);
  const pageInfo = paginate(all, page, size);
  return { logs: pageInfo.items, pageInfo };
}

export async function localPostMetrics(input: MetricsEventRequest): Promise<void> {
  await ensureLocalSeeded();
  const key = todayDayKey();
  const existing = (await dbGet<DailyMetricRecord>("metrics", key)) ?? {
    dayKey: key,
    slipsToday: 0,
    completedSecondsTotal: 0,
    totalRetries: 0,
    staffCalls: 0,
    byLang: { en: 0, hi: 0, te: 0, ta: 0 },
  };
  if (input.event === "completed") {
    existing.slipsToday += 1;
    existing.completedSecondsTotal += Math.max(0, Math.round(input.seconds));
  }
  if (input.event === "staff_called") {
    existing.staffCalls += 1;
  }
  existing.totalRetries += Math.max(0, input.retries);
  existing.byLang[input.lang] = (existing.byLang[input.lang] ?? 0) + 1;
  await dbPut("metrics", existing);
}

export async function localGetMetrics(): Promise<MetricsSummaryResponse> {
  await requireStaff(["ADMIN", "SUB_MANAGER", "OFFICER"]);
  const key = todayDayKey();
  const existing = await dbGet<DailyMetricRecord>("metrics", key);
  if (!existing) {
    return {
      slipsToday: 0,
      avgSeconds: 0,
      retries: 0,
      staffCalls: 0,
      byLang: { en: 0, hi: 0, te: 0, ta: 0 },
    };
  }
  return {
    slipsToday: existing.slipsToday,
    avgSeconds:
      existing.slipsToday > 0 ? Math.round(existing.completedSecondsTotal / existing.slipsToday) : 0,
    retries: existing.totalRetries,
    staffCalls: existing.staffCalls,
    byLang: existing.byLang,
  };
}

export async function localGetDemoSms(mobile?: string): Promise<SmsNotificationView[]> {
  await requireStaff(["ADMIN", "SUB_MANAGER", "OFFICER"]);
  const all = await dbGetAll<SmsNotificationRecord>("notifications");
  const filterMob = mobile ? normalizeMobile(mobile) : "";
  return all
    .filter((m) => (!filterMob ? true : normalizeMobile(m.mobileNumber).includes(filterMob)))
    .sort((a, b) => b.id - a.id)
    .map((m) => ({
      id: m.id,
      maskedMobile: m.maskedMobile,
      category: m.category,
      message: m.message,
      deliveryStatus: m.deliveryStatus,
      createdAt: m.createdAt,
    }));
}

export async function localReadPassbook(
  _imageBase64: string,
  options?: { isSample?: boolean },
): Promise<PassbookScanResponse> {
  await ensureLocalSeeded();
  if (options?.isSample) {
    return {
      accountNumber: "50123456789",
      name: "LAKSHMI DEVI",
      ifsc: "GSBK0000142",
      bankName: "Grameen Sahakari Bank",
      confidence: 0.95,
    };
  }
  throw new LocalApiError(
    503,
    "KEY_NOT_SET",
    "Local Demo Mode: Camera passbook OCR requires an optional cloud Gemini API key. Please say your account number or use the keypad (or try Sample Passbook).",
  );
}
