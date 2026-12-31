"use client";

import { useActionState, useCallback, useState, useTransition } from "react";
import { History, LoaderCircle, Plus } from "lucide-react";

import {
  createGeneralConversationAction,
  loadEarlierGeneralMessagesAction,
} from "@/app/workspace/assistant/actions";
import { initialFormState } from "@/lib/action-state";
import type {
  GeneralConversationDetailResponse,
  GeneralConversationResponse,
  GeneralMessageResponse,
} from "@/lib/api";

import { DocumentStatusPoller } from "../document-status-poller";
import { EmptyState, Panel, primaryButtonClassName } from "../ui";
import { GeneralConversationHeader } from "./general-conversation-header";
import { GeneralConversationSidebar } from "./general-conversation-sidebar";
import { GeneralMessageComposer } from "./general-message-composer";
import { GeneralMessageTimeline } from "./general-message-timeline";
import { GeneralWelcomeExperience } from "./general-welcome-experience";

function mergeMessagesChronologically(
  older: GeneralMessageResponse[],
  latest: GeneralMessageResponse[]
): GeneralMessageResponse[] {
  const byId = new Map<string, GeneralMessageResponse>();
  for (const msg of older) {
    byId.set(msg.id, msg);
  }
  for (const msg of latest) {
    byId.set(msg.id, msg);
  }
  return Array.from(byId.values()).sort(
    (a, b) => a.sequence_number - b.sequence_number
  );
}

// Workspace chrome shown in BOTH states: minimal title, short description and
// the History toggle + New Chat. Keeping it constant makes the welcome and the
// active conversation two distinct states of one workspace.
function WorkspaceHeader({ onOpenHistory }: { onOpenHistory: () => void }) {
  const [createState, createAction, creating] = useActionState(
    createGeneralConversationAction,
    initialFormState
  );

  return (
    <header className="flex flex-col gap-2 border-b border-[#E5E3DE] pb-3.5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="min-w-0 truncate font-editorial text-[clamp(1.4rem,2.2vw,1.85rem)] leading-tight tracking-[-0.03em] text-[#101113]">
          Ask Anything
        </h1>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenHistory}
            aria-label="Conversation history"
            aria-haspopup="dialog"
            title="History"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E5E3DE] bg-white text-[#24272C] transition-colors hover:bg-[#EAEAE4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#24272C]"
          >
            <History size={16} />
          </button>

          <form action={createAction}>
            <button
              type="submit"
              disabled={creating}
              className={primaryButtonClassName}
            >
              {creating ? (
                <LoaderCircle size={14} className="animate-spin" />
              ) : (
                <Plus size={14} />
              )}
              New Chat
            </button>
          </form>
        </div>
      </div>

      {createState.status === "error" && (
        <p role="alert" className="text-[12px] text-[#A04444]">
          {createState.message}
        </p>
      )}
    </header>
  );
}

function ActiveGeneralConversationPane({
  activeDetail,
}: {
  activeDetail: GeneralConversationDetailResponse;
}) {
  const [olderMessages, setOlderMessages] = useState<GeneralMessageResponse[]>(
    []
  );
  const [initialTotalSnapshot] = useState<number>(activeDetail.total_messages);
  const [extraRawLoaded, setExtraRawLoaded] = useState<number>(0);
  const [exhausted, setExhausted] = useState<boolean>(false);
  const [paginationError, setPaginationError] = useState<string | null>(null);
  const [loadingOlder, startLoadingOlder] = useTransition();

  const latestAsc = [...activeDetail.messages].reverse();
  const messages = mergeMessagesChronologically(olderMessages, latestAsc);

  // Offset accounts for growth since initial snapshot to reduce overlap under
  // concurrent inserts (lossless snapshots require cursor pagination).
  const rawLoadedTotal = activeDetail.messages.length + extraRawLoaded;
  const growthSinceSnapshot = Math.max(
    0,
    activeDetail.total_messages - initialTotalSnapshot
  );
  const hasMore =
    !exhausted &&
    activeDetail.messages.length > 0 &&
    extraRawLoaded + activeDetail.messages.length < activeDetail.total_messages;

  function handleLoadEarlier() {
    if (loadingOlder) return;
    setPaginationError(null);

    const targetConversationId = activeDetail.conversation.id;
    const nextOffset = rawLoadedTotal + growthSinceSnapshot;

    startLoadingOlder(async () => {
      const result = await loadEarlierGeneralMessagesAction(
        targetConversationId,
        nextOffset,
        50,
        "desc"
      );

      if (result.status === "error") {
        setPaginationError(result.message);
        return;
      }

      const fetched = result.detail.messages;
      if (fetched.length === 0) {
        setExhausted(true);
        return;
      }

      setOlderMessages((prev) =>
        mergeMessagesChronologically(prev, [...fetched].reverse())
      );
      setExtraRawLoaded((prev) => prev + fetched.length);

      const newRawTotal = rawLoadedTotal + fetched.length;
      const latestGrowth = Math.max(
        0,
        result.detail.total_messages - initialTotalSnapshot
      );
      if (newRawTotal + latestGrowth >= result.detail.total_messages) {
        setExhausted(true);
      }
    });
  }

  return (
    <Panel className="flex h-[calc(100dvh-11.5rem)] min-h-[26rem] flex-col overflow-hidden sm:h-[calc(100dvh-11rem)]">
      <GeneralConversationHeader conversation={activeDetail.conversation} />

      <GeneralMessageTimeline
        messages={messages}
        hasActiveTurn={activeDetail.conversation.has_active_turn}
        hasMore={hasMore}
        loadingEarlier={loadingOlder}
        paginationError={paginationError}
        onLoadEarlier={handleLoadEarlier}
      />

      <GeneralMessageComposer
        conversationId={activeDetail.conversation.id}
        hasActiveTurn={activeDetail.conversation.has_active_turn}
        hasExpiredTurn={activeDetail.conversation.has_expired_turn}
        isFreshConversation={activeDetail.messages.length === 0}
      />
    </Panel>
  );
}

export function GeneralAssistantWorkspace({
  conversations,
  totalConversations,
  activeDetail,
  conversationNotFound = false,
}: {
  conversations: GeneralConversationResponse[];
  totalConversations: number;
  activeDetail: GeneralConversationDetailResponse | null;
  conversationNotFound?: boolean;
}) {
  const activeConversationId = activeDetail?.conversation.id;
  const hasAnyActiveTurn =
    (activeDetail?.conversation.has_active_turn ?? false) ||
    conversations.some((conversation) => conversation.has_active_turn);

  const [historyOpen, setHistoryOpen] = useState(false);
  const openHistory = useCallback(() => setHistoryOpen(true), []);
  const closeHistory = useCallback(() => setHistoryOpen(false), []);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <DocumentStatusPoller
        active={hasAnyActiveTurn}
        intervalMs={3000}
        maxAttempts={60}
      />

      <GeneralConversationSidebar
        conversations={conversations}
        totalConversations={totalConversations}
        selectedConversationId={activeConversationId}
        open={historyOpen}
        onClose={closeHistory}
      />

      <WorkspaceHeader onOpenHistory={openHistory} />

      {conversationNotFound ? (
        <Panel className="px-5 py-10">
          <EmptyState
            title="Conversation not found"
            description="This conversation may have been deleted or does not belong to your account. Select another thread or start a new conversation."
          />
        </Panel>
      ) : !activeDetail ? (
        <GeneralWelcomeExperience />
      ) : (
        <ActiveGeneralConversationPane
          key={activeDetail.conversation.id}
          activeDetail={activeDetail}
        />
      )}
    </div>
  );
}
