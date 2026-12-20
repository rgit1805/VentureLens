import type { RagAnswer } from "@/lib/api";

/* Shared action-state shapes. Kept in a plain module (not "use server") so
 * client components can import the types and the initial values. */

export type FormState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "success"; message: string };

export const initialFormState: FormState = { status: "idle" };

export type AnswerState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "answered"; question: string; answer: RagAnswer };

export const initialAnswerState: AnswerState = { status: "idle" };
