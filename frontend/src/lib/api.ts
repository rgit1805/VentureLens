import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";

import { getSessionToken } from "@/lib/auth";

const BACKEND_API_URL = process.env.BACKEND_API_URL;

/* ------------------------------------------------------------------ *
 * Types mirroring the backend response models.
 * ------------------------------------------------------------------ */

export type Startup = {
  id: string;
  name: string;
  description: string | null;
  industry: string | null;
  stage: string | null;
  website: string | null;
  created_at: string;
  updated_at: string;
};

export type DocumentProcessingStatus =
  | "pending"
  | "processing"
  | "completed"
  | "failed";

export type StartupDocument = {
  id: string;
  startup_id: string;
  filename: string;
  file_type: string;
  processing_status: DocumentProcessingStatus;
  processing_error: string | null;
  created_at: string;
  updated_at: string;
};

export type AnswerCitation = {
  citation_id: string;
  chunk_id: string;
  document_id: string;
  filename: string;
  page_number: number | null;
  source_location: string | null;
};

export type AnswerClaim = {
  text: string;
  citation_ids: string[];
};

export type RagAnswer = {
  insufficient_evidence: boolean;
  claims: AnswerClaim[];
  citations: AnswerCitation[];
  abstention_reason: string | null;
};

export type StartupInput = {
  name: string;
  description?: string | null;
  industry?: string | null;
  stage?: string | null;
  website?: string | null;
};

export type MessageRole = "user" | "assistant";

export type MessageStatus = "pending" | "completed" | "failed";

export type MessageOrder = "asc" | "desc";

export type Conversation = {
  id: string;
  startup_id: string;
  title: string;
  created_at: string;
  updated_at: string;
  message_count: number;
  has_active_turn: boolean;
  has_expired_turn: boolean;
};

export type ConversationListResponse = {
  items: Conversation[];
  total: number;
  limit: number;
  offset: number;
};

export type MessageCitation = {
  citation_id: string;
  chunk_id: string;
  document_id: string;
  filename: string;
  page_number: number | null;
  source_location: string | null;
  source_available: boolean;
};

export type MessageAnswerPayload = {
  insufficient_evidence: boolean;
  claims: AnswerClaim[];
  citations: MessageCitation[];
  abstention_reason: string | null;
};

export type ConversationMessage = {
  id: string;
  conversation_id: string;
  sequence_number: number;
  role: MessageRole;
  status: MessageStatus;
  content: string;
  answer_payload: MessageAnswerPayload | null;
  error_message: string | null;
  created_at: string;
};

export type ConversationDetailResponse = {
  conversation: Conversation;
  messages: ConversationMessage[];
  total_messages: number;
  limit: number;
  offset: number;
  order: MessageOrder;
};

export type ConversationTurnResponse = {
  conversation: Conversation;
  user_message: ConversationMessage;
  assistant_message: ConversationMessage | null;
};

/* ------------------------------------------------------------------ *
 * General Assistant types mirroring general_conversation_schemas.py.
 * ------------------------------------------------------------------ */

export type GeneralConversationResponse = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  message_count: number;
  has_active_turn: boolean;
  has_expired_turn: boolean;
};

export type GeneralConversationListResponse = {
  items: GeneralConversationResponse[];
  total: number;
  limit: number;
  offset: number;
};

export type GeneralMessageResponse = {
  id: string;
  conversation_id: string;
  sequence_number: number;
  role: MessageRole;
  status: MessageStatus;
  content: string;
  error_message: string | null;
  model_name: string | null;
  created_at: string;
};

export type GeneralConversationDetailResponse = {
  conversation: GeneralConversationResponse;
  messages: GeneralMessageResponse[];
  total_messages: number;
  limit: number;
  offset: number;
  order: MessageOrder;
};

export type GeneralConversationTurnResponse = {
  conversation: GeneralConversationResponse;
  user_message: GeneralMessageResponse;
  assistant_message: GeneralMessageResponse | null;
};

/* ------------------------------------------------------------------ *
 * Low-level transport.
 * ------------------------------------------------------------------ */

const MAX_RETRY_AFTER_SECONDS = 7 * 24 * 60 * 60;

/**
 * Parse an HTTP Retry-After header (delay-seconds or HTTP-date) into a
 * bounded, non-negative integer number of seconds. Returns undefined for
 * missing, malformed, non-finite, or unreasonable values.
 */
function parseRetryAfterSeconds(headerValue: string | null): number | undefined {
  if (!headerValue) {
    return undefined;
  }

  const trimmed = headerValue.trim();
  if (!trimmed) {
    return undefined;
  }

  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (
      !Number.isFinite(seconds) ||
      seconds < 0 ||
      seconds > MAX_RETRY_AFTER_SECONDS
    ) {
      return undefined;
    }
    return Math.ceil(seconds);
  }

  const targetMs = Date.parse(trimmed);
  if (Number.isNaN(targetMs)) {
    return undefined;
  }

  const deltaSeconds = Math.ceil((targetMs - Date.now()) / 1000);
  if (!Number.isFinite(deltaSeconds) || deltaSeconds > MAX_RETRY_AFTER_SECONDS) {
    return undefined;
  }

  return Math.max(0, deltaSeconds);
}

export class BackendError extends Error {
  readonly status: number;
  readonly retryAfterSeconds?: number;
  readonly code?: string;

  constructor(
    message: string,
    status: number,
    retryAfterSeconds?: number,
    code?: string
  ) {
    super(message);
    this.name = "BackendError";
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
    this.code = code;
  }
}

async function readErrorDetail(response: Response): Promise<string> {
  try {
    const data: unknown = await response.json();
    const detail = (data as { detail?: unknown } | null)?.detail;

    if (typeof detail === "string") {
      return detail;
    }

    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0] as { msg?: unknown };
      if (typeof first?.msg === "string") {
        return first.msg;
      }
    }
  } catch {
    // Fall through to the generic message below.
  }

  return `Request failed with status ${response.status}.`;
}

/**
 * Perform an authenticated request against the backend.
 *
 * Throws a {@link BackendError} for any non-2xx response. The session token is
 * read from the request cookies on the server and never reaches the client.
 */
async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!BACKEND_API_URL) {
    throw new Error("Backend configuration is missing.");
  }

  const token = await getSessionToken();
  const headers = new Headers(init.headers);

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  if (typeof init.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${BACKEND_API_URL}${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });

  if (!response.ok) {
    const retryAfterSeconds = parseRetryAfterSeconds(
      response.headers.get("retry-after")
    );
    const code = response.headers.get("x-error-code") ?? undefined;
    throw new BackendError(
      await readErrorDetail(response),
      response.status,
      retryAfterSeconds,
      code
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

/**
 * Read helper used by server components. An expired or revoked session sends
 * the visitor back to the sign-in screen instead of surfacing an error page.
 */
async function read<T>(path: string): Promise<T> {
  try {
    return await request<T>(path);
  } catch (error) {
    if (
      error instanceof BackendError &&
      (error.status === 401 || error.status === 403)
    ) {
      redirect("/login");
    }

    throw error;
  }
}

/**
 * Mutation helper used by server actions. Mirrors {@link read}: a rejected or
 * expired session is routed to sign-in instead of being surfaced as a backend
 * error to a caller that cannot recover from it. A server action must let this
 * redirect propagate (see `unstable_rethrow` in the action's catch) for it to
 * reach the client.
 */
async function write<T>(path: string, init: RequestInit): Promise<T> {
  try {
    return await request<T>(path, init);
  } catch (error) {
    if (
      error instanceof BackendError &&
      (error.status === 401 || error.status === 403)
    ) {
      redirect("/login");
    }

    throw error;
  }
}

/* ------------------------------------------------------------------ *
 * Reads (deduplicated per request via React cache()).
 * ------------------------------------------------------------------ */

export const listStartups = cache(
  (): Promise<Startup[]> => read<Startup[]>("/api/v1/startups")
);

export const getStartup = cache(
  (startupId: string): Promise<Startup> =>
    read<Startup>(`/api/v1/startups/${startupId}`)
);

export const listDocuments = cache(
  (startupId: string): Promise<StartupDocument[]> =>
    read<StartupDocument[]>(`/api/v1/startups/${startupId}/documents`)
);

export const getDocument = cache(
  (startupId: string, documentId: string): Promise<StartupDocument> =>
    read<StartupDocument>(
      `/api/v1/startups/${startupId}/documents/${documentId}`
    )
);

export const listConversations = cache(
  (
    startupId: string,
    options: { limit?: number; offset?: number } = {}
  ): Promise<ConversationListResponse> => {
    const params = new URLSearchParams();
    if (options.limit !== undefined) params.set("limit", String(options.limit));
    if (options.offset !== undefined) {
      params.set("offset", String(options.offset));
    }
    const query = params.toString();
    return read<ConversationListResponse>(
      `/api/v1/startups/${startupId}/conversations${query ? `?${query}` : ""}`
    );
  }
);

export const getConversation = cache(
  (
    startupId: string,
    conversationId: string,
    options: { limit?: number; offset?: number; order?: MessageOrder } = {}
  ): Promise<ConversationDetailResponse> => {
    const params = new URLSearchParams();
    if (options.limit !== undefined) params.set("limit", String(options.limit));
    if (options.offset !== undefined) {
      params.set("offset", String(options.offset));
    }
    if (options.order !== undefined) params.set("order", options.order);
    const query = params.toString();
    return read<ConversationDetailResponse>(
      `/api/v1/startups/${startupId}/conversations/${conversationId}${
        query ? `?${query}` : ""
      }`
    );
  }
);

export const listGeneralConversations = cache(
  (
    options: { limit?: number; offset?: number } = {}
  ): Promise<GeneralConversationListResponse> => {
    const params = new URLSearchParams();
    if (options.limit !== undefined) params.set("limit", String(options.limit));
    if (options.offset !== undefined) {
      params.set("offset", String(options.offset));
    }
    const query = params.toString();
    return read<GeneralConversationListResponse>(
      `/api/v1/assistant/conversations${query ? `?${query}` : ""}`
    );
  }
);

export const getGeneralConversation = cache(
  (
    conversationId: string,
    options: { limit?: number; offset?: number; order?: MessageOrder } = {}
  ): Promise<GeneralConversationDetailResponse> => {
    const params = new URLSearchParams();
    if (options.limit !== undefined) params.set("limit", String(options.limit));
    if (options.offset !== undefined) {
      params.set("offset", String(options.offset));
    }
    if (options.order !== undefined) params.set("order", options.order);
    const query = params.toString();
    return read<GeneralConversationDetailResponse>(
      `/api/v1/assistant/conversations/${encodeURIComponent(conversationId)}${
        query ? `?${query}` : ""
      }`
    );
  }
);

/* ------------------------------------------------------------------ *
 * Mutations (invoked from server actions).
 * ------------------------------------------------------------------ */

export function createStartup(input: StartupInput): Promise<Startup> {
  return request<Startup>("/api/v1/startups", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateStartup(
  startupId: string,
  input: StartupInput
): Promise<Startup> {
  return request<Startup>(`/api/v1/startups/${startupId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function deleteStartup(startupId: string): Promise<void> {
  return request<void>(`/api/v1/startups/${startupId}`, {
    method: "DELETE",
  });
}

export function uploadDocument(
  startupId: string,
  file: File
): Promise<StartupDocument> {
  const formData = new FormData();
  formData.append("file", file);

  return request<StartupDocument>(
    `/api/v1/startups/${startupId}/documents`,
    {
      method: "POST",
      body: formData,
    }
  );
}

export function deleteDocument(
  startupId: string,
  documentId: string
): Promise<void> {
  return request<void>(
    `/api/v1/startups/${startupId}/documents/${documentId}`,
    {
      method: "DELETE",
    }
  );
}

export function askQuestion(
  startupId: string,
  question: string
): Promise<RagAnswer> {
  return request<RagAnswer>(`/api/v1/startups/${startupId}/questions`, {
    method: "POST",
    body: JSON.stringify({ question }),
  });
}

export function createConversation(
  startupId: string,
  title?: string | null
): Promise<Conversation> {
  const payload =
    title !== undefined && title !== null ? { title } : {};
  return request<Conversation>(
    `/api/v1/startups/${startupId}/conversations`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export function renameConversation(
  startupId: string,
  conversationId: string,
  title: string
): Promise<Conversation> {
  return request<Conversation>(
    `/api/v1/startups/${startupId}/conversations/${conversationId}`,
    {
      method: "PATCH",
      body: JSON.stringify({ title }),
    }
  );
}

export function deleteConversation(
  startupId: string,
  conversationId: string
): Promise<void> {
  return request<void>(
    `/api/v1/startups/${startupId}/conversations/${conversationId}`,
    {
      method: "DELETE",
    }
  );
}

export function submitConversationMessage(
  startupId: string,
  conversationId: string,
  question: string,
  clientRequestId: string
): Promise<ConversationTurnResponse> {
  return request<ConversationTurnResponse>(
    `/api/v1/startups/${startupId}/conversations/${conversationId}/messages`,
    {
      method: "POST",
      body: JSON.stringify({
        question,
        client_request_id: clientRequestId,
      }),
    }
  );
}

/* ------------------------------------------------------------------ *
 * General Assistant mutations (invoked from server actions).
 * ------------------------------------------------------------------ */

export function createGeneralConversation(
  title?: string | null
): Promise<GeneralConversationResponse> {
  const payload = title !== undefined && title !== null ? { title } : {};
  return write<GeneralConversationResponse>(
    "/api/v1/assistant/conversations",
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export function renameGeneralConversation(
  conversationId: string,
  title: string
): Promise<GeneralConversationResponse> {
  return write<GeneralConversationResponse>(
    `/api/v1/assistant/conversations/${encodeURIComponent(conversationId)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ title }),
    }
  );
}

export function deleteGeneralConversation(
  conversationId: string
): Promise<void> {
  return write<void>(
    `/api/v1/assistant/conversations/${encodeURIComponent(conversationId)}`,
    {
      method: "DELETE",
    }
  );
}

export function submitGeneralMessage(
  conversationId: string,
  content: string,
  clientRequestId: string
): Promise<GeneralConversationTurnResponse> {
  return write<GeneralConversationTurnResponse>(
    `/api/v1/assistant/conversations/${encodeURIComponent(conversationId)}/messages`,
    {
      method: "POST",
      body: JSON.stringify({
        content,
        client_request_id: clientRequestId,
      }),
    }
  );
}
