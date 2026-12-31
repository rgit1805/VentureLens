"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type {
  AnswerState,
  ConversationTurnState,
  FormState,
} from "@/lib/action-state";
import {
  BackendError,
  askQuestion,
  createConversation,
  createStartup,
  deleteConversation,
  deleteDocument,
  deleteStartup,
  getConversation,
  renameConversation,
  submitConversationMessage,
  updateStartup,
  uploadDocument,
  type Conversation,
  type ConversationDetailResponse,
  type Startup,
  type StartupInput,
} from "@/lib/api";

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const ALLOWED_EXTENSIONS = [".pdf", ".docx", ".txt"];
const MAX_QUESTION_LENGTH = 2000;
const MAX_CONVERSATION_TITLE_LENGTH = 255;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toFormError(error: unknown): FormState {
  if (error instanceof BackendError) {
    return {
      status: "error",
      message: error.message,
      httpStatus: error.status,
    };
  }

  return {
    status: "error",
    message: "Something went wrong. Please try again.",
  };
}

function readTrimmed(formData: FormData, key: string): string {
  const raw = formData.get(key);
  return typeof raw === "string" ? raw.trim() : "";
}

function readStartupInput(formData: FormData): {
  name: string;
  input: StartupInput;
} {
  const name = readTrimmed(formData, "name");
  const description = readTrimmed(formData, "description");
  const industry = readTrimmed(formData, "industry");
  const stage = readTrimmed(formData, "stage");
  const website = readTrimmed(formData, "website");

  return {
    name,
    input: {
      name,
      description: description || null,
      industry: industry || null,
      stage: stage || null,
      website: website || null,
    },
  };
}

export async function createStartupAction(
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const { name, input } = readStartupInput(formData);

  if (!name) {
    return { status: "error", message: "A startup name is required." };
  }

  let created: Startup;

  try {
    created = await createStartup(input);
  } catch (error) {
    return toFormError(error);
  }

  revalidatePath("/workspace");
  revalidatePath("/workspace/startups");
  redirect(`/workspace/startups/${created.id}`);
}

export async function updateStartupAction(
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const startupId = readTrimmed(formData, "startupId");

  if (!startupId) {
    return { status: "error", message: "Missing startup reference." };
  }

  const { name, input } = readStartupInput(formData);

  if (!name) {
    return { status: "error", message: "A startup name is required." };
  }

  try {
    await updateStartup(startupId, input);
  } catch (error) {
    return toFormError(error);
  }

  revalidatePath("/workspace");
  revalidatePath("/workspace/startups");
  revalidatePath(`/workspace/startups/${startupId}`);
  redirect(`/workspace/startups/${startupId}`);
}

export async function deleteStartupAction(
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const startupId = readTrimmed(formData, "startupId");

  if (!startupId) {
    return { status: "error", message: "Missing startup reference." };
  }

  try {
    await deleteStartup(startupId);
  } catch (error) {
    return toFormError(error);
  }

  revalidatePath("/workspace");
  revalidatePath("/workspace/startups");
  redirect("/workspace/startups");
}

export async function uploadDocumentAction(
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const startupId = readTrimmed(formData, "startupId");

  if (!startupId) {
    return { status: "error", message: "Missing startup reference." };
  }

  const file = formData.get("file");

  if (!(file instanceof File) || file.size === 0) {
    return {
      status: "error",
      message: "Choose a PDF, DOCX, or TXT file to upload.",
    };
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return { status: "error", message: "Files must be 25 MB or smaller." };
  }

  const extension = `.${file.name.split(".").pop()?.toLowerCase() ?? ""}`;

  if (!ALLOWED_EXTENSIONS.includes(extension)) {
    return {
      status: "error",
      message: "Unsupported file format. Allowed formats: PDF, DOCX, TXT.",
    };
  }

  try {
    await uploadDocument(startupId, file);
  } catch (error) {
    return toFormError(error);
  }

  revalidatePath(`/workspace/startups/${startupId}`);
  revalidatePath(`/workspace/startups/${startupId}/documents`);

  return {
    status: "success",
    message: `${file.name} accepted and queued for processing.`,
  };
}

export async function deleteDocumentAction(
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const startupId = readTrimmed(formData, "startupId");
  const documentId = readTrimmed(formData, "documentId");

  if (!startupId || !documentId) {
    return { status: "error", message: "Missing document reference." };
  }

  try {
    await deleteDocument(startupId, documentId);
  } catch (error) {
    return toFormError(error);
  }

  revalidatePath("/workspace");
  revalidatePath(`/workspace/startups/${startupId}`);
  revalidatePath(`/workspace/startups/${startupId}/documents`);
  redirect(`/workspace/startups/${startupId}/documents`);
}

export async function askQuestionAction(
  _prev: AnswerState,
  formData: FormData
): Promise<AnswerState> {
  const startupId = readTrimmed(formData, "startupId");
  const question = readTrimmed(formData, "question");

  if (!startupId) {
    return { status: "error", message: "Missing startup reference." };
  }

  if (!question) {
    return { status: "error", message: "Enter a question to research." };
  }

  try {
    const answer = await askQuestion(startupId, question);

    return { status: "answered", question, answer };
  } catch (error) {
    if (error instanceof BackendError) {
      return { status: "error", message: error.message };
    }

    return {
      status: "error",
      message: "Research is temporarily unavailable.",
    };
  }
}

export async function createConversationAction(
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const startupId = readTrimmed(formData, "startupId");
  const rawTitle = formData.get("title");
  let title: string | undefined;

  if (!startupId) {
    return { status: "error", message: "Missing startup reference." };
  }

  if (rawTitle !== null) {
    if (typeof rawTitle !== "string") {
      return {
        status: "error",
        message: "Conversation title must be text.",
      };
    }
    const trimmedTitle = rawTitle.trim();
    if (!trimmedTitle) {
      return {
        status: "error",
        message: "A conversation title cannot be empty.",
      };
    }
    if (trimmedTitle.length > MAX_CONVERSATION_TITLE_LENGTH) {
      return {
        status: "error",
        message: "Conversation title must be 255 characters or fewer.",
      };
    }
    title = trimmedTitle;
  }

  let created: Conversation;

  try {
    created = await createConversation(startupId, title);
  } catch (error) {
    return toFormError(error);
  }

  revalidatePath(`/workspace/startups/${startupId}`);
  revalidatePath(`/workspace/startups/${startupId}/research`);
  redirect(
    `/workspace/startups/${startupId}/research?conversation=${created.id}`
  );
}

export async function renameConversationAction(
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const startupId = readTrimmed(formData, "startupId");
  const conversationId = readTrimmed(formData, "conversationId");
  const title = readTrimmed(formData, "title");

  if (!startupId || !conversationId) {
    return { status: "error", message: "Missing conversation reference." };
  }

  if (!title) {
    return { status: "error", message: "A conversation title is required." };
  }

  if (title.length > MAX_CONVERSATION_TITLE_LENGTH) {
    return {
      status: "error",
      message: "Conversation title must be 255 characters or fewer.",
    };
  }

  try {
    await renameConversation(startupId, conversationId, title);
  } catch (error) {
    return toFormError(error);
  }

  revalidatePath(`/workspace/startups/${startupId}/research`);
  return { status: "success", message: "Conversation renamed." };
}

export async function deleteConversationAction(
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const startupId = readTrimmed(formData, "startupId");
  const conversationId = readTrimmed(formData, "conversationId");

  if (!startupId || !conversationId) {
    return { status: "error", message: "Missing conversation reference." };
  }

  try {
    await deleteConversation(startupId, conversationId);
  } catch (error) {
    return toFormError(error);
  }

  revalidatePath("/workspace");
  revalidatePath(`/workspace/startups/${startupId}`);
  revalidatePath(`/workspace/startups/${startupId}/research`);
  redirect(`/workspace/startups/${startupId}/research`);
}

export async function submitConversationMessageAction(
  _prev: ConversationTurnState,
  formData: FormData
): Promise<ConversationTurnState> {
  const startupId = readTrimmed(formData, "startupId");
  const conversationId = readTrimmed(formData, "conversationId");
  const question = readTrimmed(formData, "question");
  const clientRequestId = readTrimmed(formData, "clientRequestId");

  if (!startupId || !conversationId) {
    return {
      status: "error",
      message: "Missing conversation reference.",
      clientRequestId,
      question,
    };
  }

  if (!question) {
    return {
      status: "error",
      message: "Enter a question to research.",
      clientRequestId,
      question,
    };
  }

  if (question.length > MAX_QUESTION_LENGTH) {
    return {
      status: "error",
      message: "Questions must be 2,000 characters or fewer.",
      clientRequestId,
      question,
    };
  }

  if (!clientRequestId || !UUID_PATTERN.test(clientRequestId)) {
    return {
      status: "error",
      message: "Invalid request identifier. Please try again.",
      clientRequestId,
      question,
    };
  }

  try {
    const turn = await submitConversationMessage(
      startupId,
      conversationId,
      question,
      clientRequestId
    );

    revalidatePath(`/workspace/startups/${startupId}/research`);
    return {
      status: "submitted",
      clientRequestId,
      turn,
    };
  } catch (error) {
    if (error instanceof BackendError) {
      return {
        status: "error",
        message: error.message,
        httpStatus: error.status,
        clientRequestId,
        question,
      };
    }

    return {
      status: "error",
      message: "Research is temporarily unavailable. Please try again.",
      clientRequestId,
      question,
    };
  }
}

export async function loadEarlierMessagesAction(
  startupId: string,
  conversationId: string,
  offset: number
): Promise<
  | { status: "ok"; detail: ConversationDetailResponse }
  | { status: "error"; message: string; httpStatus?: number }
> {
  const cleanStartupId = startupId.trim();
  const cleanConversationId = conversationId.trim();

  if (!cleanStartupId || !cleanConversationId) {
    return { status: "error", message: "Missing conversation reference." };
  }

  const safeOffset = Number.isInteger(offset) && offset >= 0 ? offset : 0;

  try {
    const detail = await getConversation(cleanStartupId, cleanConversationId, {
      limit: 50,
      offset: safeOffset,
      order: "desc",
    });
    return { status: "ok", detail };
  } catch (error) {
    if (error instanceof BackendError) {
      return {
        status: "error",
        message: error.message,
        httpStatus: error.status,
      };
    }

    return {
      status: "error",
      message: "Unable to load earlier messages.",
    };
  }
}
