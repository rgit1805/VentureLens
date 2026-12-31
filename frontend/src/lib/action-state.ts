import type {
  ConversationTurnResponse,
  GeneralConversationTurnResponse,
  RagAnswer,
} from "@/lib/api";

/* Shared action-state shapes. Kept in a plain module (not "use server") so
 * client components can import the types and the initial values. */

export type FormState =
  | { status: "idle" }
  | { status: "error"; message: string; httpStatus?: number }
  | { status: "success"; message: string };

export const initialFormState: FormState = { status: "idle" };

export type AnswerState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "answered"; question: string; answer: RagAnswer };

export const initialAnswerState: AnswerState = { status: "idle" };

export type ConversationTurnState =
  | { status: "idle" }
  | {
      status: "error";
      message: string;
      httpStatus?: number;
      clientRequestId: string;
      question: string;
    }
  | {
      status: "submitted";
      clientRequestId: string;
      turn: ConversationTurnResponse;
    };

export const initialConversationTurnState: ConversationTurnState = {
  status: "idle",
};

export type GeneralConversationTurnState =
  | { status: "idle" }
  | {
      status: "error";
      message: string;
      httpStatus?: number;
      code?: string;
      retryAfterSeconds?: number;
      clientRequestId: string;
      content: string;
    }
  | {
      status: "submitted";
      clientRequestId: string;
      turn: GeneralConversationTurnResponse;
    };

export const initialGeneralConversationTurnState: GeneralConversationTurnState =
  {
    status: "idle",
  };
