import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ResearchWorkspace } from "@/components/workspace/research-workspace";
import { PageShell } from "@/components/workspace/ui";
import {
  BackendError,
  getConversation,
  getStartup,
  listConversations,
  listDocuments,
  type ConversationDetailResponse,
  type Startup,
} from "@/lib/api";

export const metadata: Metadata = {
  title: "Research Assistant",
};

// Verifies the company and loads live conversations and documents per request.
export const instant = false;

async function loadStartup(startupId: string): Promise<Startup> {
  try {
    return await getStartup(startupId);
  } catch (error) {
    // Unknown ids return 404; malformed ids fail validation with 422. Both
    // describe an address that does not resolve to a company.
    if (
      error instanceof BackendError &&
      (error.status === 404 || error.status === 422)
    ) {
      notFound();
    }

    throw error;
  }
}

async function loadSelectedConversation(
  startupId: string,
  conversationId: string | undefined
): Promise<{
  detail: ConversationDetailResponse | null;
  notFound: boolean;
}> {
  if (!conversationId) {
    return { detail: null, notFound: false };
  }

  try {
    const detail = await getConversation(startupId, conversationId, {
      limit: 50,
      offset: 0,
      order: "desc",
    });
    return { detail, notFound: false };
  } catch (error) {
    // Only treat missing/malformed conversation IDs as an inline notice.
    // Auth redirects (401/403) and system errors (500/network) propagate.
    if (
      error instanceof BackendError &&
      (error.status === 404 || error.status === 422)
    ) {
      return { detail: null, notFound: true };
    }

    throw error;
  }
}

export default async function ResearchPage({
  params,
  searchParams,
}: {
  params: Promise<{ startupId: string }>;
  searchParams: Promise<{ conversation?: string | string[] }>;
}) {
  const { startupId } = await params;
  const resolvedSearchParams = await searchParams;
  const rawConversation = resolvedSearchParams.conversation;
  const selectedConversationId =
    typeof rawConversation === "string" && rawConversation.trim()
      ? rawConversation.trim()
      : undefined;

  const startup = await loadStartup(startupId);
  const [conversationList, documents, selected] = await Promise.all([
    listConversations(startup.id, { limit: 50, offset: 0 }),
    listDocuments(startup.id),
    loadSelectedConversation(startup.id, selectedConversationId),
  ]);

  return (
    <PageShell
      maxWidth="max-w-[1360px]"
      gap="gap-4"
      padding="px-4 py-4 sm:px-6 sm:py-5 lg:px-8"
    >
      <ResearchWorkspace
        startup={startup}
        documents={documents}
        conversations={conversationList.items}
        totalConversations={conversationList.total}
        activeDetail={selected.detail}
        conversationNotFound={selected.notFound}
      />
    </PageShell>
  );
}
