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
  type: FlowType | "help";
  helpCategory?: string;
  message?: string;
  maskedAccount?: string;
  name?: string;
  amount?: number;
  lang: Lang;
  createdAt: string;
  status: "waiting" | "served";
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
