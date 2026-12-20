"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type { AnswerState, FormState } from "@/lib/action-state";
import {
  BackendError,
  askQuestion,
  createStartup,
  deleteStartup,
  updateStartup,
  uploadDocument,
  type Startup,
  type StartupInput,
} from "@/lib/api";

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const ALLOWED_EXTENSIONS = [".pdf", ".docx", ".txt"];

function toFormError(error: unknown): FormState {
  if (error instanceof BackendError) {
    return { status: "error", message: error.message };
  }

  return {
    status: "error",
    message: "Something went wrong. Please try again.",
  };
}

function readTrimmed(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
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
