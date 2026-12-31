"use server";

import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";

import type {
  FormState,
  GeneralConversationTurnState,
} from "@/lib/action-state";
import {
  BackendError,
  createGeneralConversation,
  deleteGeneralConversation,
  getGeneralConversation,
  renameGeneralConversation,
  submitGeneralMessage,
  type GeneralConversationDetailResponse,
  type GeneralConversationResponse,
  type MessageOrder,
} from "@/lib/api";

const ASSISTANT_PATH = "/workspace/assistant";
const MAX_TITLE_LENGTH = 255;
const MAX_MESSAGE_LENGTH = 4000;
const MIN_PAGE_LIMIT = 1;
const MAX_PAGE_LIMIT = 100;
const DEFAULT_PAGE_LIMIT = 50;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readTrimmedString(formData: FormData, key: string): string {
  const raw = formData.get(key);
  return typeof raw === "string" ? raw.trim() : "";
}

function isValidUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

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

function toSafeMessageError(error: BackendError): {
  message: string;
  code?: string;
  retryAfterSeconds?: number;
} {
  if (error.status === 429) {
    return {
      message: error.message,
      code: error.code,
      retryAfterSeconds: error.retryAfterSeconds,
    };
  }

  if (error.status === 404) {
    return {
      message: "Conversation not found.",
      code: error.code,
    };
  }

  if (error.status === 409 || error.status === 422 || error.status === 503) {
    return {
      message: error.message,
      code: error.code,
    };
  }

  return {
    message: "Unable to send message right now. Please try again.",
    code: error.code,
  };
}

export async function createGeneralConversationAction(
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const rawTitle = formData.get("title");
  let title: string | undefined;

  // Distinguish an omitted title (null) from an explicitly supplied value.
  if (rawTitle !== null) {
    if (typeof rawTitle !== "string") {
      return {
        status: "error",
        message: "Conversation title must be text.",
      };
    }

    const trimmed = rawTitle.trim();
    if (!trimmed) {
      return {
        status: "error",
        message: "A conversation title cannot be empty.",
      };
    }

    if (trimmed.length > MAX_TITLE_LENGTH) {
      return {
        status: "error",
        message: "Conversation title must be 255 characters or fewer.",
      };
    }

    title = trimmed;
  }

  let created: GeneralConversationResponse;

  try {
    created = await createGeneralConversation(title);
  } catch (error) {
    unstable_rethrow(error);
    return toFormError(error);
  }

  revalidatePath(ASSISTANT_PATH);
  redirect(`${ASSISTANT_PATH}?conversation=${encodeURIComponent(created.id)}`);
}

export async function renameGeneralConversationAction(
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const conversationId = readTrimmedString(formData, "conversationId");
  const rawTitle = formData.get("title");

  if (!conversationId || !isValidUuid(conversationId)) {
    return {
      status: "error",
      message: "Invalid conversation reference.",
    };
  }

  if (typeof rawTitle !== "string") {
    return {
      status: "error",
      message: "Conversation title must be text.",
    };
  }

  const title = rawTitle.trim();
  if (!title) {
    return {
      status: "error",
      message: "A conversation title is required.",
    };
  }

  if (title.length > MAX_TITLE_LENGTH) {
    return {
      status: "error",
      message: "Conversation title must be 255 characters or fewer.",
    };
  }

  try {
    await renameGeneralConversation(conversationId, title);
  } catch (error) {
    unstable_rethrow(error);
    return toFormError(error);
  }

  revalidatePath(ASSISTANT_PATH);
  return { status: "success", message: "Conversation renamed." };
}

export async function deleteGeneralConversationAction(
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const conversationId = readTrimmedString(formData, "conversationId");

  if (!conversationId || !isValidUuid(conversationId)) {
    return {
      status: "error",
      message: "Invalid conversation reference.",
    };
  }

  try {
    await deleteGeneralConversation(conversationId);
  } catch (error) {
    unstable_rethrow(error);
    return toFormError(error);
  }

  revalidatePath(ASSISTANT_PATH);
  redirect(ASSISTANT_PATH);
}

export async function submitGeneralMessageAction(
  _prev: GeneralConversationTurnState,
  formData: FormData
): Promise<GeneralConversationTurnState> {
  const conversationId = readTrimmedString(formData, "conversationId");
  const clientRequestId = readTrimmedString(formData, "clientRequestId");
  const rawContent = formData.get("content");

  if (typeof rawContent !== "string") {
    return {
      status: "error",
      message: "Message content must be text.",
      httpStatus: 422,
      clientRequestId,
      content: "",
    };
  }

  const content = rawContent.trim();

  if (!conversationId || !isValidUuid(conversationId)) {
    return {
      status: "error",
      message: "Invalid conversation reference.",
      httpStatus: 422,
      clientRequestId,
      content,
    };
  }

  if (!content) {
    return {
      status: "error",
      message: "Enter a message to send.",
      httpStatus: 422,
      clientRequestId,
      content,
    };
  }

  if (content.length > MAX_MESSAGE_LENGTH) {
    return {
      status: "error",
      message: "Messages must be 4,000 characters or fewer.",
      httpStatus: 422,
      clientRequestId,
      content,
    };
  }

  if (!clientRequestId || !isValidUuid(clientRequestId)) {
    return {
      status: "error",
      message: "Invalid request identifier. Please try again.",
      httpStatus: 422,
      clientRequestId,
      content,
    };
  }

  try {
    const turn = await submitGeneralMessage(
      conversationId,
      content,
      clientRequestId
    );

    revalidatePath(ASSISTANT_PATH);
    return {
      status: "submitted",
      clientRequestId,
      turn,
    };
  } catch (error) {
    unstable_rethrow(error);

    if (error instanceof BackendError) {
      const safe = toSafeMessageError(error);
      return {
        status: "error",
        message: safe.message,
        httpStatus: error.status,
        code: safe.code,
        retryAfterSeconds: safe.retryAfterSeconds,
        clientRequestId,
        content,
      };
    }

    // Network/transport failure: delivery outcome is unconfirmed.
    return {
      status: "error",
      message:
        "Delivery could not be confirmed. Retry the same request to avoid duplicate messages.",
      clientRequestId,
      content,
    };
  }
}

export async function loadEarlierGeneralMessagesAction(
  conversationId: string,
  offset: number,
  limit: number = DEFAULT_PAGE_LIMIT,
  order: MessageOrder = "desc"
): Promise<
  | { status: "ok"; detail: GeneralConversationDetailResponse }
  | { status: "error"; message: string; httpStatus?: number }
> {
  if (typeof conversationId !== "string") {
    return { status: "error", message: "Invalid conversation reference." };
  }

  const cleanConversationId = conversationId.trim();
  if (!cleanConversationId || !isValidUuid(cleanConversationId)) {
    return { status: "error", message: "Invalid conversation reference." };
  }

  if (!Number.isInteger(offset) || offset < 0) {
    return { status: "error", message: "Invalid pagination offset." };
  }

  if (
    !Number.isInteger(limit) ||
    limit < MIN_PAGE_LIMIT ||
    limit > MAX_PAGE_LIMIT
  ) {
    return { status: "error", message: "Invalid pagination limit." };
  }

  if (order !== "asc" && order !== "desc") {
    return { status: "error", message: "Invalid message order." };
  }

  try {
    const detail = await getGeneralConversation(cleanConversationId, {
      limit,
      offset,
      order,
    });
    return { status: "ok", detail };
  } catch (error) {
    unstable_rethrow(error);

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
