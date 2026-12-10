import { ApiHttpError, type CreateTicketRequest, type CreateTicketResponse } from "../api";
import type { SlipData } from "../types";

export interface PrintSlipFlowInput {
  slip: SlipData;
  ticketPayload?: CreateTicketRequest;
  createTicketFn: (
    input: CreateTicketRequest,
    idempotencyKey?: string,
  ) => Promise<CreateTicketResponse>;
  idempotencyKey: string;
  onPrint: (finalSlip: SlipData) => void;
  onError: (message: string) => void;
}

/**
 * Submits the ticket to the backend before printing; aborts printing and reports an error on failure.
 */
export async function submitTicketAndPrint({
  slip,
  ticketPayload,
  createTicketFn,
  idempotencyKey,
  onPrint,
  onError,
}: PrintSlipFlowInput): Promise<void> {
  if (!ticketPayload) {
    onError("Ticket details are missing. No slip was printed.");
    return;
  }

  try {
    const res = await createTicketFn(ticketPayload, idempotencyKey);
    onPrint({
      ...slip,
      token: res.token,
    });
  } catch (err) {
    const message =
      err instanceof ApiHttpError
        ? err.serverMessage || err.code
        : "Unable to reach the banking server. No slip was printed.";
    onError(message);
  }
}
