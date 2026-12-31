import type { Metadata } from "next";

import { GeneralAssistantWorkspace } from "@/components/workspace/assistant/general-assistant-workspace";
import { PageShell } from "@/components/workspace/ui";
import {
  BackendError,
  getGeneralConversation,
  listGeneralConversations,
  type GeneralConversationDetailResponse,
} from "@/lib/api";

export const metadata: Metadata = {
  title: "Ask Anything",
};

// Reads the authenticated user's conversations and the selected thread per
// request, so this route renders on the server rather than prerendering.
export const instant = false;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function loadSelectedConversation(
  conversationId: string | undefined
): Promise<{
  detail: GeneralConversationDetailResponse | null;
  notFound: boolean;
}> {
  if (!conversationId) {
    return { detail: null, notFound: false };
  }

  // A value that cannot be a conversation UUID is never sent to the API.
  if (!UUID_PATTERN.test(conversationId)) {
    return { detail: null, notFound: true };
  }

  try {
    const detail = await getGeneralConversation(conversationId, {
      limit: 50,
      offset: 0,
      order: "desc",
    });
    return { detail, notFound: false };
  } catch (error) {
    // Only treat missing/malformed conversations as an inline notice.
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

export default async function GeneralAssistantPage({
  searchParams,
}: {
  searchParams: Promise<{ conversation?: string | string[] }>;
}) {
  const resolvedSearchParams = await searchParams;
  const rawConversation = resolvedSearchParams.conversation;
  const selectedConversationId =
    typeof rawConversation === "string" && rawConversation.trim()
      ? rawConversation.trim()
      : undefined;

  const [conversationList, selected] = await Promise.all([
    listGeneralConversations({ limit: 50, offset: 0 }),
    loadSelectedConversation(selectedConversationId),
  ]);

  return (
    <PageShell
      maxWidth="max-w-[1360px]"
      gap="gap-4"
      padding="px-4 py-4 sm:px-6 sm:py-5 lg:px-8"
    >
      <GeneralAssistantWorkspace
        conversations={conversationList.items}
        totalConversations={conversationList.total}
        activeDetail={selected.detail}
        conversationNotFound={selected.notFound}
      />
    </PageShell>
  );
}
