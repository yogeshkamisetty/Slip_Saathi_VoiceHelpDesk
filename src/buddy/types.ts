export type {
  BuddyExtractedFields,
  BuddyFormCode,
  BuddyHistoryTurn,
  BuddyIntent,
  BuddyLang,
  BuddyRequestBody,
  BuddyResponsePayload,
} from "../../shared/buddyHandler";

export interface BuddyChatMessage {
  id: string;
  role: "user" | "buddy";
  text: string;
  response?: import("../../shared/buddyHandler").BuddyResponsePayload;
  createdAt: number;
}
