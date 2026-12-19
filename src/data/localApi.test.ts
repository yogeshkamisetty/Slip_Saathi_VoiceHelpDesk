import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  localApproveTicket,
  localCreateTicket,
  localDecidePermissionRequest,
  localGetFdRecords,
  localGetHealth,
  localGetLedgerEntries,
  localGetTickets,
  localListBranches,
  localListForms,
  localLoginStaff,
  localLogoutStaff,
  localSendOtp,
  localServeTicket,
  localSubmitPermissionRequest,
  localVerifyAuditChain,
  localVerifyKycAccount,
  localVerifyOtp,
  runExpirySweep,
  localGetDemoSms,
} from "./localApi";
import {
  __setUseMemoryFallbackForTests,
  dbGetAll,
  dbPut,
  dbReserveNumericIds,
  getLocalDataVersion,
} from "./localDb";
import { DEMO_STAFF_CREDENTIALS, resetLocalDemoData } from "./seed";
import type { AuditLogRecord, PermissionRequestRecord, TicketRecord } from "./types";

describe("local-first data engine (src/data/localApi)", () => {
  beforeEach(async () => {
    __setUseMemoryFallbackForTests(true);
    await resetLocalDemoData();
  });

  it("returns instant local health with zero fetch calls", async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const health = await localGetHealth();
    const branches = await localListBranches();
    const forms = await localListForms();

    expect(health.ok).toBe(true);
    expect(health.mode).toBe("local");
    expect(health.demoSmsMode).toBe("demo");
    expect(branches.length).toBe(2);
    expect(forms.some((f) => f.tier === "DIRECT")).toBe(true);
    expect(forms.some((f) => f.tier === "APPROVAL_REQUIRED")).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("blocks duplicate KYC approval with 409 CONFLICT and writes balanced opening ledger legs", async () => {
    await localLoginStaff(DEMO_STAFF_CREDENTIALS[0].username, DEMO_STAFF_CREDENTIALS[0].password);

    // Account #9 is seeded as PENDING_VERIFICATION with ₹5,000 opening balance
    const verified = await localVerifyKycAccount(9, true, "OK");
    expect(verified.status).toBe("ACTIVE");
    expect(verified.kycStatus).toBe("VERIFIED");

    // Second approval attempt MUST throw 409 CONFLICT
    await expect(localVerifyKycAccount(9, true, "Repeat")).rejects.toMatchObject({
      status: 409,
      code: "KYC_ALREADY_DECIDED",
    });

    const { entries } = await localGetLedgerEntries(0, 100);
    const acc9Legs = entries.filter((e) => e.accountId === 9);
    expect(acc9Legs.length).toBe(2);
    expect(acc9Legs[0].entryGroupId).toBe(acc9Legs[1].entryGroupId);
    const credit = acc9Legs.find((l) => l.debitCredit === "CREDIT");
    const debit = acc9Legs.find((l) => l.debitCredit === "DEBIT");
    expect(credit?.amount).toBe(5000);
    expect(debit?.amount).toBe(5000);
    await localLogoutStaff();
  });

  it("enforces Two-Tier Permission Gate for withdraw > ₹50,000 and FD booking", async () => {
    // High-value withdrawal WITHOUT permissionRequestId -> blocked with 403
    await expect(
      localCreateTicket({
        branchCode: "GSB-0142",
        type: "withdraw",
        name: "SAVITRI DEVI",
        amount: 60000,
        lang: "en",
      }),
    ).rejects.toMatchObject({
      status: 403,
      code: "PERMISSION_REQUIRED",
    });

    // Submit Tier 2 permission request for FD
    const req = await localSubmitPermissionRequest({
      formCode: "fd",
      branchCode: "GSB-0142",
      accountId: 1,
      applicantName: "SAVITRI DEVI",
      requestedAmount: 20000,
      purposeNote: "2-year family FD",
      lang: "en",
    });
    expect(req.status).toBe("PERMISSION_PENDING");

    // Approve in staff portal
    await localLoginStaff(DEMO_STAFF_CREDENTIALS[1].username, DEMO_STAFF_CREDENTIALS[1].password);
    const decided = await localDecidePermissionRequest(req.id, true, "Verified");
    expect(decided.status).toBe("PERMISSION_APPROVED");
    expect(decided.approvalCode).toBeTruthy();

    // Get OTP for account #1 and verify
    const otpRes = await localSendOtp(1, "FD");
    const smsList = await localGetDemoSms();
    const otpCode = smsList[0].message.match(/\b(\d{6})\b/)?.[1] ?? "";
    expect(otpCode.length).toBe(6);
    const verifiedOtp = await localVerifyOtp(otpRes.challengeId, otpCode);

    // Create FD ticket using unlocked permission + OTP
    const ticket = await localCreateTicket({
      branchCode: "GSB-0142",
      type: "fd",
      accountId: 1,
      amount: 20000,
      fdTenure: "2 Years",
      otpVerificationToken: verifiedOtp.verificationToken,
      permissionRequestId: req.id,
      lang: "en",
    });
    expect(ticket.token).toBe("A-001");

    // Maker-Checker: a DIFFERENT officer settles the FD ticket approved by submgr.office1
    await localLogoutStaff();
    await localLoginStaff(DEMO_STAFF_CREDENTIALS[3].username, DEMO_STAFF_CREDENTIALS[3].password);
    await localServeTicket(ticket.id);
    const fds = await localGetFdRecords(0, 10);
    expect(fds.items.length).toBe(1);
    expect(fds.items[0].principal).toBe(20000);
    expect(fds.items[0].status).toBe("ACTIVE");
    await localLogoutStaff();
  });

  it("enforces true Maker-Checker: approver cannot also settle/pay out the same ticket (403)", async () => {
    await localLoginStaff(DEMO_STAFF_CREDENTIALS[0].username, DEMO_STAFF_CREDENTIALS[0].password);

    // Insert a high-value withdrawal ticket awaiting approval
    const ticketId = "TKT-MC-1";
    await dbPut<TicketRecord>("tickets", {
      id: ticketId,
      token: "A-099",
      tokenDay: new Date().toISOString().slice(0, 10),
      branchCode: "GSB-0142",
      zoneCode: "OFFICE_1",
      type: "withdraw",
      priority: "HIGH",
      accountId: 1,
      maskedAccount: "XXXX XXXX 4521",
      name: "SAVITRI DEVI",
      amount: 60000,
      lang: "en",
      status: "PENDING_APPROVAL",
      otpVerified: true,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    });

    // Manager approves
    await localApproveTicket(ticketId, true, "OK");

    // Same Manager attempts to settle/pay out -> MUST reject 403 MAKER_CHECKER_VIOLATION
    await expect(localServeTicket(ticketId)).rejects.toMatchObject({
      status: 403,
      code: "MAKER_CHECKER_VIOLATION",
    });

    // Different officer settles -> succeeds!
    await localLogoutStaff();
    await localLoginStaff(DEMO_STAFF_CREDENTIALS[3].username, DEMO_STAFF_CREDENTIALS[3].password);
    const served = await localServeTicket(ticketId);
    expect(served.status).toBe("SERVED");
    expect(served.approvedBy).toBe("manager.admin");
    expect(served.servedBy).toBe("officer.counter1");
    await localLogoutStaff();
  });

  it("enforces 30-second OTP resend cooldown", async () => {
    await localSendOtp(1, "WITHDRAW");
    await expect(localSendOtp(1, "WITHDRAW")).rejects.toMatchObject({
      status: 429,
      code: "OTP_COOLDOWN",
    });
  });

  it("expires overdue tickets and approved permissions and supports pagination", async () => {
    const pastIso = new Date(Date.now() - 60_000).toISOString();
    await dbPut<TicketRecord>("tickets", {
      id: "TKT-EXP-1",
      token: "A-050",
      tokenDay: "2020-01-01",
      branchCode: "GSB-0142",
      zoneCode: "OFFICE_1",
      type: "deposit",
      priority: "STANDARD",
      lang: "en",
      status: "WAITING",
      otpVerified: false,
      createdAt: pastIso,
      expiresAt: pastIso,
    });
    await dbPut<PermissionRequestRecord>("permissions", {
      id: "REQ-EXP-1",
      formCode: "fd",
      branchCode: "GSB-0142",
      zoneCode: "OFFICE_1",
      applicantName: "TEST USER",
      lang: "en",
      status: "PERMISSION_APPROVED",
      createdAt: pastIso,
      expiresAt: pastIso,
    });

    const swept = await runExpirySweep();
    expect(swept.expiredTickets).toBeGreaterThanOrEqual(1);
    expect(swept.expiredPermissions).toBeGreaterThanOrEqual(1);

    await localLoginStaff(DEMO_STAFF_CREDENTIALS[0].username, DEMO_STAFF_CREDENTIALS[0].password);
    const page1 = await localGetTickets(undefined, 0, 1);
    expect(page1.pageInfo.size).toBe(1);
    expect(page1.tickets.length).toBe(1);
    const allPerms = await dbGetAll<PermissionRequestRecord>("permissions");
    expect(allPerms.find((p) => p.id === "REQ-EXP-1")?.status).toBe("EXPIRED");
    await localLogoutStaff();
  });

  it("caches numeric IDs safely, bumps dataVersion on mutation, and throttles routine expiry sweeps", async () => {
    const v0 = getLocalDataVersion();
    const id1 = await dbReserveNumericIds("ledger", 2);
    const id2 = await dbReserveNumericIds("ledger", 1);
    expect(id2).toBe(id1 + 2);

    // Direct write with a higher numeric ID must advance the cached counter to avoid collisions
    const jumpedId = id2 + 50;
    await dbPut("ledger", {
      id: jumpedId,
      entryGroupId: "LG-JUMP",
      accountId: 1,
      debitCredit: "CREDIT",
      contraAccount: "BRANCH_CASH_VAULT",
      entryType: "CREDIT",
      amount: 100,
      balanceBefore: 0,
      balanceAfter: 100,
      description: "jump test",
      performedBy: "test",
      createdAt: new Date().toISOString(),
    });
    expect(getLocalDataVersion()).toBeGreaterThan(v0);
    expect(await dbReserveNumericIds("ledger", 1)).toBe(jumpedId + 1);

    // Insert overdue ticket right after an initial sweep -> routine call within 30s skips scan
    await runExpirySweep();
    const pastIso = new Date(Date.now() - 60_000).toISOString();
    await dbPut<TicketRecord>("tickets", {
      id: "TKT-THROTTLE-1",
      token: "A-077",
      tokenDay: "2020-01-01",
      branchCode: "GSB-0142",
      zoneCode: "OFFICE_1",
      type: "deposit",
      priority: "STANDARD",
      lang: "en",
      status: "WAITING",
      otpVerified: false,
      createdAt: pastIso,
      expiresAt: pastIso,
    });
    const throttled = await runExpirySweep();
    expect(throttled.expiredTickets).toBe(0);

    // Explicit timestamp always executes immediately
    const forced = await runExpirySweep(Date.now());
    expect(forced.expiredTickets).toBe(1);
  });

  it("maintains an intact SHA-256 audit hash chain and detects tampering", async () => {
    await localLoginStaff(DEMO_STAFF_CREDENTIALS[0].username, DEMO_STAFF_CREDENTIALS[0].password);
    await localVerifyKycAccount(9, true, "Chain test");

    const intact = await localVerifyAuditChain();
    expect(intact.valid).toBe(true);
    expect(intact.checkedCount).toBeGreaterThanOrEqual(3);
    expect(intact.tipHash).toMatch(/^[a-f0-9]{64}$/);

    // Tamper with an audit entry's details directly in storage -> verification must fail!
    const logs = await dbGetAll<AuditLogRecord>("auditLogs");
    const target = logs.find((l) => l.action === "KYC_VERIFIED");
    expect(target).toBeDefined();
    await dbPut<AuditLogRecord>("auditLogs", {
      ...target!,
      details: "TAMPERED_ENTRY",
    });

    const tampered = await localVerifyAuditChain();
    expect(tampered.valid).toBe(false);
    expect(tampered.brokenAtId).toBe(target!.id);
    await localLogoutStaff();
  });
});
