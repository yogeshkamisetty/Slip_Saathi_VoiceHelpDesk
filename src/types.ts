export type Lang = "en" | "hi" | "te" | "ta";

export type MicState =
  | "idle"
  | "starting"
  | "speaking"
  | "listening"
  | "speechDetected"
  | "processing"
  | "error";

export type FlowType = "deposit" | "withdraw" | "fd" | "address";

export type NoteDenomination = "500" | "200" | "100" | "50" | "20" | "10" | "5" | "2" | "1";

export type Notes = Partial<Record<NoteDenomination, number>>;

export type TFn = (key: string, params?: Record<string, string | number>) => string;

export type StaffRole = "ADMIN" | "SUB_MANAGER" | "OFFICER";

export interface StaffSession {
  username: string;
  fullName: string;
  role: StaffRole;
  zoneCode: string;
}

export interface BankBranch {
  code: string;
  name: string;
  branchName: string;
  city: string;
  ifscPrefix: string;
  zoneCode: string;
  accountLength: number;
}

export interface CustomerSession {
  accountId: number;
  bankCode: string;
  bankName: string;
  branchName: string;
  maskedAccount: string;
  maskedName: string;
  maskedMobile: string;
  status: string;
  kycStatus: string;
  preferredLang: string;
  verifiedHolderName?: string;
  availableBalance?: number;
}

export interface SlipData {
  type: FlowType;
  bankName: string;
  branchName: string;
  branchCode: string;
  date: string;
  accountNumber: string;
  name: string;
  amount: number;
  amountWords: string;
  notes?: Notes;
  fdTenure?: string;
  newAddress?: string;
  token?: string;
  fromPassbook?: boolean;
}

export interface Ticket {
  id: string;
  token: string;
  branchCode?: string;
  zoneCode?: string;
  type: FlowType | "help";
  priority?: "HIGH" | "MEDIUM" | "STANDARD";
  helpCategory?: string;
  message?: string;
  maskedAccount?: string;
  name?: string;
  amount?: number;
  fdTenure?: string;
  newAddress?: string;
  panReminder?: boolean;
  permissionRequestId?: string;
  lang: Lang;
  createdAt: string;
  status: string;
  otpVerified?: boolean;
  approvedBy?: string;
  approvedAt?: string;
  servedBy?: string;
  servedAt?: string;
  cancelledBy?: string;
  cancelledAt?: string;
  handledBy?: string;
}

export interface BranchSettings {
  bankName: string;
  branchName: string;
  branchCode: string;
  accountLength: number | null;
}

export type StepIconName =
  | "language"
  | "purpose"
  | "account"
  | "passbook"
  | "name"
  | "amount"
  | "notes"
  | "fd"
  | "address"
  | "summary"
  | "done"
  | "help";
