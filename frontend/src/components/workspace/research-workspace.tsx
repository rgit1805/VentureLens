"use client";

import { useActionState, useCallback, useState, useTransition } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  History,
  LoaderCircle,
  PanelRightOpen,
  Plus,
} from "lucide-react";

import {
  createConversationAction,
  loadEarlierMessagesAction,
} from "@/app/workspace/actions";
import { initialFormState } from "@/lib/action-state";
import type {
  Conversation,
  ConversationDetailResponse,
  ConversationMessage,
  Startup,
  StartupDocument,
} from "@/lib/api";
import { formatDate } from "@/lib/format";

import { AnswerView } from "./answer-view";
import { ConversationHeader } from "./conversation-header";
import { ConversationSidebar } from "./conversation-sidebar";
import { DocumentStatusPoller } from "./document-status-poller";
import { MessageComposer } from "./message-composer";
import { ResearchEvidencePanel } from "./research-evidence-panel";
import { ResearchWelcomeExperience } from "./research-welcome-experience";
import {
  EmptyState,
  Panel,
  StatusPill,
  primaryButtonClassName,
  secondaryButtonClassName,
} from "./ui";

function mergeMessagesChronologically(
  older: ConversationMessage[],
  latest: ConversationMessage[]
): ConversationMessage[] {
  const byId = new Map<string, ConversationMessage>();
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

function ResearchWorkspaceHeader({
  startupId,
  showEvidenceToggle,
  evidenceOpen,
  onToggleEvidence,
  onOpenHistory,
}: {
  startupId: string;
  showEvidenceToggle: boolean;
  evidenceOpen: boolean;
  onToggleEvidence: () => void;
  onOpenHistory: () => void;
}) {
  const [createState, createAction, creating] = useActionState(
    createConversationAction,
    initialFormState
  );

  return (
    <header className="flex flex-col gap-2 border-b border-[#E5E3DE] pb-3.5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="min-w-0 truncate font-editorial text-[clamp(1.4rem,2.2vw,1.85rem)] leading-tight tracking-[-0.03em] text-[#111315]">
          Research Assistant
        </h1>

        <div className="flex shrink-0 items-center gap-2">
          <Link
            href={`/workspace/startups/${startupId}`}
            className={`${secondaryButtonClassName} hidden sm:inline-flex`}
          >
            <ArrowLeft size={14} />
            Overview
          </Link>

          <button
            type="button"
            onClick={onOpenHistory}
            aria-label="Research history"
            aria-haspopup="dialog"
            title="Research history"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E5E3DE] bg-white text-[#24272C] transition-colors hover:bg-[#F4F2ED] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9A477]"
          >
            <History size={16} />
          </button>

          {showEvidenceToggle && !evidenceOpen && (
            <button
              type="button"
              onClick={onToggleEvidence}
              aria-label="Open evidence panel"
              title="Open evidence panel"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E3DE] bg-white px-3 text-[12px] font-medium text-[#24272C] transition-colors hover:bg-[#F4F2ED] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9A477]"
            >
              <PanelRightOpen size={15} />
              <span className="hidden md:inline">Evidence</span>
            </button>
          )}

          <form action={createAction}>
            <input type="hidden" name="startupId" value={startupId} />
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
              New Research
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

function UserMessageBlock({ message }: { message: ConversationMessage }) {
  return (
    <div className="mx-auto flex w-full max-w-[820px] flex-col items-end">
      <article className="max-w-[min(100%,34rem)] rounded-2xl rounded-br-md bg-[#111315] px-4 py-3 text-[#F4F2ED]">
        <p className="whitespace-pre-wrap break-words text-[14px] leading-relaxed">
          {message.content}
        </p>
      </article>

      <div className="mt-1.5 flex items-center gap-2 pr-1">
        {message.status !== "completed" && (
          <StatusPill status={message.status} />
        )}
        <span className="type-caption text-[#8D969F]">
          {formatDate(message.created_at)}
        </span>
      </div>

      {message.status === "failed" && message.error_message && (
        <p
          role="alert"
          className="mt-2 max-w-[min(100%,34rem)] rounded-lg border border-[#C65D5D]/35 bg-[#C65D5D]/[0.06] px-3.5 py-2.5 text-right text-[12px] text-[#A04444]"
        >
          {message.error_message}
        </p>
      )}
    </div>
  );
}

function AssistantMessageBlock({
  startupId,
  message,
  onSelectCitation,
}: {
  startupId: string;
  message: ConversationMessage;
  onSelectCitation: (messageSequence: number, citationId: string) => void;
}) {
  return (
    <article className="mx-auto w-full max-w-[820px]">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full bg-[#C9A477]"
          />
          <span className="type-overline text-[#6C747B]">
            EVIDENCE-BACKED ANALYSIS
          </span>
          <span className="font-mono text-[10px] text-[#8D969F]">
            #{message.sequence_number}
          </span>
        </div>

        <span className="type-caption text-[#8D969F]">
          {formatDate(message.created_at)}
        </span>
      </div>

      <div className="border-l-2 border-[#C9A477]/45 pl-4">
        {message.answer_payload ? (
          <AnswerView
            answer={message.answer_payload}
            startupId={startupId}
            onSelectCitation={(citationId) =>
              onSelectCitation(message.sequence_number, citationId)
            }
          />
        ) : (
          <p className="type-body-sm whitespace-pre-wrap text-[#24272C]">
            {message.content}
          </p>
        )}
      </div>
    </article>
  );
}

function ActiveConversationPane({
  startup,
  documents,
  activeDetail,
  evidenceOpen,
  onOpenEvidence,
  onCloseEvidence,
}: {
  startup: Startup;
  documents: StartupDocument[];
  activeDetail: ConversationDetailResponse;
  evidenceOpen: boolean;
  onOpenEvidence: () => void;
  onCloseEvidence: () => void;
}) {
  const [olderMessages, setOlderMessages] = useState<ConversationMessage[]>([]);
  const [initialTotalSnapshot] = useState<number>(activeDetail.total_messages);
  const [extraRawLoaded, setExtraRawLoaded] = useState<number>(0);
  const [exhausted, setExhausted] = useState<boolean>(false);
  const [paginationError, setPaginationError] = useState<string | null>(null);
  const [highlightedCitationKey, setHighlightedCitationKey] = useState<
    string | null
  >(null);
  const [loadingOlder, startLoadingOlder] = useTransition();

  const latestAsc = [...activeDetail.messages].reverse();
  const messages = mergeMessagesChronologically(olderMessages, latestAsc);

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

    const nextOffset = rawLoadedTotal + growthSinceSnapshot;

    startLoadingOlder(async () => {
      const result = await loadEarlierMessagesAction(
        startup.id,
        activeDetail.conversation.id,
        nextOffset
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

  function handleSelectCitation(messageSequence: number, citationId: string) {
    setHighlightedCitationKey(`${messageSequence}:${citationId}`);
    if (!evidenceOpen) {
      onOpenEvidence();
    }
  }

  return (
    <Panel className="flex h-[calc(100dvh-11rem)] min-h-[28rem] flex-col overflow-hidden lg:flex-row">
      {/* Main conversation column (~70–75% width when evidence panel is open) */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <ConversationHeader
          startupId={startup.id}
          conversation={activeDetail.conversation}
        />

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {hasMore && (
            <div className="flex flex-col items-center gap-2 border-b border-[#E5E3DE] bg-[#FCFCFB] px-5 py-3">
              <button
                type="button"
                onClick={handleLoadEarlier}
                disabled={loadingOlder}
                className={secondaryButtonClassName}
              >
                {loadingOlder && (
                  <LoaderCircle size={13} className="animate-spin" />
                )}
                {loadingOlder ? "Loading…" : "Load earlier messages"}
              </button>

              {paginationError && (
                <p role="alert" className="text-[12px] text-[#A04444]">
                  {paginationError}
                </p>
              )}
            </div>
          )}

          {messages.length === 0 ? (
            <div className="mx-auto max-w-[820px] px-5 py-10">
              <EmptyState
                title={`Investigate ${startup.name}`}
                description="Ask a question grounded in this company's processed documents. Supported claims link to their sources in the evidence panel."
              />
            </div>
          ) : (
            <div
              role="log"
              aria-live="polite"
              aria-label="Research conversation messages"
              className="flex flex-col gap-6 px-4 py-6 sm:px-6"
            >
              {messages.map((message) =>
                message.role === "user" ? (
                  <UserMessageBlock key={message.id} message={message} />
                ) : (
                  <AssistantMessageBlock
                    key={message.id}
                    startupId={startup.id}
                    message={message}
                    onSelectCitation={handleSelectCitation}
                  />
                )
              )}

              {activeDetail.conversation.has_active_turn && (
                <div
                  role="status"
                  className="mx-auto flex w-full max-w-[820px] items-center gap-2.5"
                >
                  <span aria-hidden="true" className="flex items-center gap-1">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#C9A477]" />
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#C9A477] [animation-delay:150ms]" />
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#C9A477] [animation-delay:300ms]" />
                  </span>
                  <span className="type-caption text-[#8D969F]">
                    Analyzing evidence and drafting response…
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        <MessageComposer
          key={activeDetail.conversation.id}
          startupId={startup.id}
          conversationId={activeDetail.conversation.id}
          hasActiveTurn={activeDetail.conversation.has_active_turn}
          hasExpiredTurn={activeDetail.conversation.has_expired_turn}
          isFreshConversation={activeDetail.messages.length === 0}
        />
      </div>

      {/* Collapsible right-hand evidence panel (~25–30% width on desktop) */}
      {evidenceOpen && (
        <ResearchEvidencePanel
          startupId={startup.id}
          documents={documents}
          messages={messages}
          highlightedCitationKey={highlightedCitationKey}
          onClose={onCloseEvidence}
        />
      )}
    </Panel>
  );
}

export function ResearchWorkspace({
  startup,
  documents,
  conversations,
  totalConversations,
  activeDetail,
  conversationNotFound = false,
}: {
  startup: Startup;
  documents: StartupDocument[];
  conversations: Conversation[];
  totalConversations: number;
  activeDetail: ConversationDetailResponse | null;
  conversationNotFound?: boolean;
}) {
  const activeConversationId = activeDetail?.conversation.id;
  const hasAnyActiveTurn =
    (activeDetail?.conversation.has_active_turn ?? false) ||
    conversations.some((conversation) => conversation.has_active_turn);
  const hasProcessingDocs = documents.some(
    (doc) =>
      doc.processing_status === "pending" ||
      doc.processing_status === "processing"
  );

  const [historyOpen, setHistoryOpen] = useState(false);
  const [evidenceOpen, setEvidenceOpen] = useState(true);

  const openHistory = useCallback(() => setHistoryOpen(true), []);
  const closeHistory = useCallback(() => setHistoryOpen(false), []);
  const openEvidence = useCallback(() => setEvidenceOpen(true), []);
  const closeEvidence = useCallback(() => setEvidenceOpen(false), []);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <DocumentStatusPoller
        active={hasAnyActiveTurn || hasProcessingDocs}
        intervalMs={3000}
        maxAttempts={60}
      />

      <ConversationSidebar
        startupId={startup.id}
        conversations={conversations}
        totalConversations={totalConversations}
        selectedConversationId={activeConversationId}
        open={historyOpen}
        onClose={closeHistory}
      />

      <ResearchWorkspaceHeader
        startupId={startup.id}
        showEvidenceToggle={Boolean(activeDetail)}
        evidenceOpen={evidenceOpen}
        onToggleEvidence={openEvidence}
        onOpenHistory={openHistory}
      />

      {conversationNotFound ? (
        <Panel className="px-5 py-10">
          <EmptyState
            title="Conversation not found"
            description="This conversation may have been deleted or belongs to a different startup. Select an existing thread or start a new research session."
          />
        </Panel>
      ) : !activeDetail ? (
        <ResearchWelcomeExperience
          startup={startup}
          documents={documents}
          conversationCount={totalConversations}
        />
      ) : (
        <ActiveConversationPane
          key={activeDetail.conversation.id}
          startup={startup}
          documents={documents}
          activeDetail={activeDetail}
          evidenceOpen={evidenceOpen}
          onOpenEvidence={openEvidence}
          onCloseEvidence={closeEvidence}
        />
      )}
    </div>
  );
}
