import type { FlowType, Lang, StaffRole } from "../types";

export type FormTier = "DIRECT" | "APPROVAL_REQUIRED";

export type FormCode =
  | "deposit"
  | "withdraw"
  | "withdraw_high"
  | "help"
  | "cheque_deposit"
  | "fd"
  | "address"
  | "new_account"
  | "cheque_book"
  | "nominee";

export type PermissionStatus =
  | "PERMISSION_PENDING"
  | "PERMISSION_APPROVED"
  | "PERMISSION_REJECTED"
  | "FORM_FILLED"
  | "EXPIRED"
  | "CANCELLED";

export interface PageResult<T> {
  items: T[];
  total: number;
  page: number;
  size: number;
  totalPages: number;
}

export interface BankBranchRecord {
  code: string;
  name: string;
  branchName: string;
  city: string;
  ifscPrefix: string;
  zoneCode: "OFFICE_1" | "OFFICE_2";
  accountLength: number;
  active: boolean;
}

export interface BankAccountRecord {
  id: number;
  bankCode: string;
  accountNumber: string;
  mobileNumber: string;
  holderName: string;
  dateOfBirth?: string;
  address: string;
  kycIdType: "AADHAAR" | "VOTER_ID" | "PAN";
  kycIdLast4: string;
  accountType: "SAVINGS" | "JAN_DHAN";
  balance: number;
  dailyWithdrawn: number;
  dailyWithdrawnDate?: string;
  preferredLang: Lang;
  status: "ACTIVE" | "PENDING_VERIFICATION" | "REJECTED";
  kycStatus: "VERIFIED" | "PENDING" | "REJECTED";
  verifiedBy?: string;
  verifiedAt?: string;
  createdAt: string;
}

export interface StaffUserRecord {
  id: number;
  username: string;
  fullName: string;
  role: StaffRole;
  zoneCode: "ALL" | "OFFICE_1" | "OFFICE_2";
  passwordSalt: string;
  passwordHash: string;
  active: boolean;
  failedAttempts: number;
  lockedUntil?: string;
  createdAt: string;
}

export interface FormDefinitionRecord {
  code: FormCode;
  flowType?: FlowType | "help";
  tier: FormTier;
  titleEn: string;
  titleHi: string;
  titleTe: string;
  descriptionEn: string;
  descriptionHi: string;
  descriptionTe: string;
  requiresOtpForLinked: boolean;
  maxDirectAmount?: number;
  panReminderThreshold?: number;
  active: boolean;
}

export interface PermissionRequestRecord {
  id: string;
  formCode: FormCode;
  branchCode: string;
  zoneCode: string;
  accountId?: number;
  maskedAccount?: string;
  applicantName: string;
  mobileNumber?: string;
  maskedMobile?: string;
  requestedAmount?: number;
  purposeNote?: string;
  lang: Lang;
  status: PermissionStatus;
  approvalCode?: string;
  approvedBy?: string;
  approvedAt?: string;
  decidedBy?: string;
  decidedAt?: string;
  decisionReason?: string;
  expiresAt?: string;
  consumedTicketId?: string;
  createdAt: string;
}

export interface TicketRecord {
  id: string;
  token: string;
  tokenDay: string;
  branchCode: string;
  zoneCode: string;
  type: FlowType | "help" | "cheque_deposit" | "cheque_book" | "nominee";
  priority: "HIGH" | "MEDIUM" | "STANDARD";
  helpCategory?: string;
  message?: string;
  accountId?: number;
  maskedAccount?: string;
  name?: string;
  amount?: number;
  fdTenure?: string;
  newAddress?: string;
  panReminder?: boolean;
  permissionRequestId?: string;
  lang: Lang;
  status: "WAITING" | "PENDING_APPROVAL" | "APPROVED" | "REJECTED" | "SERVED" | "CANCELLED" | "EXPIRED";
  otpVerified: boolean;
  idempotencyKey?: string;
  approvedBy?: string;
  approvedAt?: string;
  servedBy?: string;
  servedAt?: string;
  cancelledBy?: string;
  cancelledAt?: string;
  handledBy?: string;
  createdAt: string;
  expiresAt: string;
}

export interface LedgerEntryRecord {
  id: number;
  entryGroupId: string;
  accountId: number;
  ticketId?: string;
  debitCredit: "DEBIT" | "CREDIT";
  contraAccount: "BRANCH_CASH_VAULT" | "FD_LIABILITY" | "CUSTOMER_OPENING";
  entryType: "CREDIT" | "DEBIT" | "FD_LOCK" | "OPENING_CONTRA" | "VAULT_CONTRA" | "FD_CONTRA";
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  description: string;
  performedBy: string;
  createdAt: string;
}

export interface FdRecord {
  id: string;
  accountId: number;
  ticketId: string;
  token: string;
  branchCode: string;
  holderName: string;
  maskedAccount: string;
  principal: number;
  tenureCode: string;
  interestRate: number;
  maturityAmount: number;
  maturityDate: string;
  status: "ACTIVE" | "CLOSED" | "MATURED";
  createdBy: string;
  createdAt: string;
}

export interface OtpChallengeRecord {
  id: string;
  mobileNumber: string;
  accountId: number;
  purpose: "WITHDRAW" | "FD" | "ADDRESS_CHANGE" | "ACCOUNT_LOGIN" | "BALANCE";
  salt: string;
  otpHash: string;
  attempts: number;
  verified: boolean;
  consumed: boolean;
  verificationToken?: string;
  createdAt: string;
  expiresAt: string;
}

export interface SmsNotificationRecord {
  id: number;
  mobileNumber: string;
  maskedMobile: string;
  category: "OTP" | "KYC_VERIFIED" | "KYC_REJECTED" | "REGISTERED" | "TX_ALERT" | "PERMISSION";
  message: string;
  deliveryStatus: "LOCAL_DEMO_LOGGED";
  createdAt: string;
}

export interface AuditLogRecord {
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

export interface AuditChainVerificationResult {
  valid: boolean;
  checkedCount: number;
  brokenAtId?: number;
  reason?: string;
  tipHash?: string;
}

export interface DailyMetricRecord {
  dayKey: string;
  slipsToday: number;
  completedSecondsTotal: number;
  totalRetries: number;
  staffCalls: number;
  byLang: Record<Lang, number>;
}

export interface StaffSessionTokenRecord {
  username: string;
  fullName: string;
  role: StaffRole;
  zoneCode: "ALL" | "OFFICE_1" | "OFFICE_2";
  issuedAt: string;
  expiresAt: string;
}

export interface LocalDbMetaRecord {
  key: string;
  value: string;
}

export interface KioskDraftRecord {
  id: "current";
  step: string;
  lang: Lang;
  flowType: FlowType;
  branchCode: string;
  amount: number;
  name: string;
  accountDigits: string;
  fdTenure: string;
  newAddress: string;
  permissionRequestId?: string;
  updatedAt: string;
}

export interface SmsGateway {
  send(input: {
    mobileNumber: string;
    category: SmsNotificationRecord["category"];
    message: string;
  }): Promise<SmsNotificationRecord>;
}
