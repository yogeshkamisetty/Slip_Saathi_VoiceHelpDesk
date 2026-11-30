import crypto from "node:crypto";

export type TicketLang = "en" | "hi" | "te" | "ta";
export type TicketType = "deposit" | "withdraw" | "fd" | "address" | "help";
export type TicketStatus = "waiting" | "served";
export type MetricEventType = "completed" | "abandoned" | "staff_called";
export type MetricMode = "voice" | "test";

export interface StoredTicket {
  id: string;
  token: string;
  branchCode: string;
  type: TicketType;
  helpCategory?: string;
  message?: string;
  maskedAccount?: string;
  name?: string;
  amount?: number;
  lang: TicketLang;
  createdAt: string;
  status: TicketStatus;
}

interface InternalTicket extends StoredTicket {
  createdAtMs: number;
}

export interface CreateTicketInput {
  branchCode: string;
  type: TicketType;
  helpCategory?: string;
  message?: string;
  maskedAccount?: string;
  name?: string;
  amount?: number;
  lang: TicketLang;
}

export interface MetricEventInput {
  event: MetricEventType;
  lang: TicketLang;
  mode: MetricMode;
  seconds: number;
  retries: number;
  usedPassbook: boolean;
}

export interface MetricsSummary {
  slipsToday: number;
  avgSeconds: number;
  retries: number;
  staffCalls: number;
  byLang: Record<TicketLang, number>;
}

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

/**
 * Replaces any run of 6 or more digits (with optional spaces or hyphens between digits)
 * with "XXXX" so account numbers or phone numbers are never stored in ticket messages.
 */
export function redactLongDigitRuns(message: string): string {
  return message.replace(/\d(?:[ -]*\d){5,}/g, "XXXX");
}

function formatDayKey(timestampMs: number): string {
  const d = new Date(timestampMs);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export class MemoryStore {
  private tickets: InternalTicket[] = [];
  private tokenDayKey = "";
  private tokenCounter = 0;

  private metricsDayKey = "";
  private completedCount = 0;
  private completedSecondsTotal = 0;
  private totalRetries = 0;
  private staffCallsCount = 0;
  private langCounts: Record<TicketLang, number> = {
    en: 0,
    hi: 0,
    te: 0,
    ta: 0,
  };

  constructor(private readonly now: () => number = () => Date.now()) {}

  private purgeExpired(nowMs: number): void {
    this.tickets = this.tickets.filter((ticket) => nowMs - ticket.createdAtMs <= TWO_HOURS_MS);
  }

  private nextToken(nowMs: number): string {
    const dayKey = formatDayKey(nowMs);
    if (dayKey !== this.tokenDayKey) {
      this.tokenDayKey = dayKey;
      this.tokenCounter = 0;
    }
    this.tokenCounter += 1;
    return `A-${String(this.tokenCounter).padStart(3, "0")}`;
  }

  private ensureMetricsDay(nowMs: number): void {
    const dayKey = formatDayKey(nowMs);
    if (dayKey !== this.metricsDayKey) {
      this.metricsDayKey = dayKey;
      this.completedCount = 0;
      this.completedSecondsTotal = 0;
      this.totalRetries = 0;
      this.staffCallsCount = 0;
      this.langCounts = { en: 0, hi: 0, te: 0, ta: 0 };
    }
  }

  createTicket(input: CreateTicketInput): { id: string; token: string } {
    const nowMs = this.now();
    this.purgeExpired(nowMs);

    const id = crypto.randomUUID();
    const token = this.nextToken(nowMs);
    const sanitizedMessage =
      input.message !== undefined ? redactLongDigitRuns(input.message) : undefined;

    const record: InternalTicket = {
      id,
      token,
      branchCode: input.branchCode,
      type: input.type,
      ...(input.helpCategory !== undefined ? { helpCategory: input.helpCategory } : {}),
      ...(sanitizedMessage !== undefined ? { message: sanitizedMessage } : {}),
      ...(input.maskedAccount !== undefined ? { maskedAccount: input.maskedAccount } : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.amount !== undefined ? { amount: input.amount } : {}),
      lang: input.lang,
      createdAt: new Date(nowMs).toISOString(),
      status: "waiting",
      createdAtMs: nowMs,
    };

    this.tickets.push(record);
    return { id, token };
  }

  listTickets(branchCode?: string): StoredTicket[] {
    const nowMs = this.now();
    this.purgeExpired(nowMs);

    return this.tickets
      .filter((t) => (branchCode ? t.branchCode === branchCode : true))
      .map(({ createdAtMs: _createdAtMs, ...publicTicket }) => publicTicket);
  }

  markServed(id: string): boolean {
    const nowMs = this.now();
    this.purgeExpired(nowMs);

    const found = this.tickets.find((t) => t.id === id);
    if (!found) {
      return false;
    }
    found.status = "served";
    return true;
  }

  recordMetric(input: MetricEventInput): void {
    const nowMs = this.now();
    this.ensureMetricsDay(nowMs);

    this.totalRetries += input.retries;
    this.langCounts[input.lang] += 1;

    if (input.event === "completed") {
      this.completedCount += 1;
      this.completedSecondsTotal += input.seconds;
    } else if (input.event === "staff_called") {
      this.staffCallsCount += 1;
    }
  }

  getMetrics(): MetricsSummary {
    const nowMs = this.now();
    this.ensureMetricsDay(nowMs);

    const avgSeconds =
      this.completedCount > 0 ? Math.round(this.completedSecondsTotal / this.completedCount) : 0;

    return {
      slipsToday: this.completedCount,
      avgSeconds,
      retries: this.totalRetries,
      staffCalls: this.staffCallsCount,
      byLang: { ...this.langCounts },
    };
  }
}

export function createStore(now?: () => number): MemoryStore {
  return new MemoryStore(now);
}
