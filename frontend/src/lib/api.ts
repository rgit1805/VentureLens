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

/* ------------------------------------------------------------------ *
 * Low-level transport.
 * ------------------------------------------------------------------ */

export class BackendError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "BackendError";
    this.status = status;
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
    throw new BackendError(await readErrorDetail(response), response.status);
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

export function askQuestion(
  startupId: string,
  question: string
): Promise<RagAnswer> {
  return request<RagAnswer>(`/api/v1/startups/${startupId}/questions`, {
    method: "POST",
    body: JSON.stringify({ question }),
  });
}
