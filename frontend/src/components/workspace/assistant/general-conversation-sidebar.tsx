"use client";

import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Check,
  LoaderCircle,
  MessageSquarePlus,
  MessagesSquare,
  Pencil,
  Search,
  Trash2,
  X,
} from "lucide-react";

import {
  createGeneralConversationAction,
  deleteGeneralConversationAction,
  renameGeneralConversationAction,
} from "@/app/workspace/assistant/actions";
import { initialFormState, type FormState } from "@/lib/action-state";
import type { GeneralConversationResponse } from "@/lib/api";
import { formatDate } from "@/lib/format";

import { inputClassName, primaryButtonClassName } from "../ui";

const ASSISTANT_ROUTE = "/workspace/assistant";
const MAX_TITLE_LENGTH = 255;

function HistoryConversationItem({
  conversation,
  active,
  onNavigate,
}: {
  conversation: GeneralConversationResponse;
  active: boolean;
  onNavigate: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(conversation.title);

  async function handleRename(
    prev: FormState,
    formData: FormData
  ): Promise<FormState> {
    const result = await renameGeneralConversationAction(prev, formData);
    if (result.status === "success") {
      setEditing(false);
    }
    return result;
  }

  const [renameState, renameAction, renaming] = useActionState(
    handleRename,
    initialFormState
  );
  const [deleteState, deleteAction, deleting] = useActionState(
    deleteGeneralConversationAction,
    initialFormState
  );

  return (
    <li className={`relative ${active ? "bg-[#F4F2ED]" : ""}`}>
      {active && (
        <span
          aria-hidden="true"
          className="absolute bottom-2 left-0 top-2 w-[2px] rounded-full bg-[#C9A477]"
        />
      )}

      <div className="flex items-start gap-1 px-2 py-1.5">
        <Link
          href={`${ASSISTANT_ROUTE}?conversation=${encodeURIComponent(conversation.id)}`}
          onClick={onNavigate}
          aria-current={active ? "page" : undefined}
          className={`min-w-0 flex-1 rounded-lg px-2 py-1.5 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9A477] ${
            active ? "text-[#101113]" : "text-[#24272C] hover:bg-[#F4F2ED]/70"
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <p className="min-w-0 truncate text-[12.5px] font-medium">
              {conversation.title}
            </p>

            {conversation.has_active_turn && (
              <span
                title="Response generating"
                aria-label="Response generating"
                className="mt-1 h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-[#C28B3C]"
              />
            )}

            {!conversation.has_active_turn &&
              conversation.has_expired_turn && (
                <span
                  title="Previous response timed out"
                  aria-label="Previous response timed out"
                  className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#C65D5D]"
                />
              )}
          </div>

          <p className="mt-1 text-[11px] text-[#6C747B]">
            <span className="tabular-nums">
              {conversation.message_count}{" "}
              {conversation.message_count === 1 ? "message" : "messages"}
            </span>
            {" · "}
            {formatDate(conversation.updated_at)}
          </p>
        </Link>

        <div className="flex shrink-0 items-center gap-0.5 pt-0.5">
          <button
            type="button"
            onClick={() => {
              setDraftTitle(conversation.title);
              setEditing((previous) => !previous);
            }}
            aria-label={`Rename ${conversation.title}`}
            title="Rename"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8D969F] transition-colors hover:bg-white hover:text-[#24272C] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9A477]"
          >
            <Pencil size={14} />
          </button>

          <form action={deleteAction}>
            <input type="hidden" name="conversationId" value={conversation.id} />

            <button
              type="submit"
              disabled={deleting}
              aria-label={`Delete ${conversation.title}`}
              title="Delete"
              onClick={(event) => {
                const confirmed = window.confirm(
                  `Delete “${conversation.title}”? This will permanently remove all messages in this conversation.`
                );
                if (!confirmed) {
                  event.preventDefault();
                }
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8D969F] transition-colors hover:bg-[#C65D5D]/10 hover:text-[#A04444] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C65D5D] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {deleting ? (
                <LoaderCircle size={14} className="animate-spin" />
              ) : (
                <Trash2 size={14} />
              )}
            </button>
          </form>
        </div>
      </div>

      {editing && (
        <form
          action={renameAction}
          className="flex items-center gap-1.5 px-4 pb-3 pt-1"
        >
          <input type="hidden" name="conversationId" value={conversation.id} />

          <label
            htmlFor={`general-history-title-${conversation.id}`}
            className="sr-only"
          >
            Conversation title
          </label>

          <input
            id={`general-history-title-${conversation.id}`}
            name="title"
            type="text"
            required
            maxLength={MAX_TITLE_LENGTH}
            value={draftTitle}
            onChange={(event) => setDraftTitle(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                // Keep the overlay open; only cancel the inline rename.
                event.stopPropagation();
                setDraftTitle(conversation.title);
                setEditing(false);
              }
            }}
            className={`${inputClassName} h-8 flex-1 py-1`}
          />

          <button
            type="submit"
            disabled={renaming || !draftTitle.trim()}
            aria-label="Save title"
            title="Save"
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#101113] text-[#F3F2EE] transition-colors hover:bg-[#24272C] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#101113] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {renaming ? (
              <LoaderCircle size={14} className="animate-spin" />
            ) : (
              <Check size={14} />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setDraftTitle(conversation.title);
              setEditing(false);
            }}
            aria-label="Cancel rename"
            title="Cancel"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E3DE] bg-white text-[#24272C] transition-colors hover:bg-[#EAEAE4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#24272C]"
          >
            <X size={14} />
          </button>
        </form>
      )}

      {renameState.status === "error" && (
        <p role="alert" className="px-4 pb-3 text-[11px] text-[#A04444]">
          {renameState.message}
        </p>
      )}

      {deleteState.status === "error" && (
        <p role="alert" className="px-4 pb-3 text-[11px] text-[#A04444]">
          {deleteState.message}
        </p>
      )}
    </li>
  );
}

export function GeneralConversationSidebar({
  conversations,
  totalConversations,
  selectedConversationId,
  open,
  onClose,
}: {
  conversations: GeneralConversationResponse[];
  totalConversations: number;
  selectedConversationId?: string;
  open: boolean;
  onClose: () => void;
}) {
  const [createState, createAction, creating] = useActionState(
    createGeneralConversationAction,
    initialFormState
  );
  const [query, setQuery] = useState("");

  const closeButtonRef = useRef<HTMLButtonElement>(null);

  // Closing the panel also clears the search so reopening starts fresh.
  const handleClose = useCallback(() => {
    setQuery("");
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        handleClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    closeButtonRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, handleClose]);

  const normalizedQuery = query.trim().toLowerCase();
  const visibleConversations = normalizedQuery
    ? conversations.filter((conversation) =>
        conversation.title.toLowerCase().includes(normalizedQuery)
      )
    : conversations;

  return (
    <>
      <button
        type="button"
        aria-label="Close conversation history"
        tabIndex={open ? 0 : -1}
        onClick={handleClose}
        className={`fixed inset-0 z-40 bg-[#101113]/45 backdrop-blur-[1px] transition-opacity duration-300 ${
          open
            ? "pointer-events-auto opacity-100"
            : "pointer-events-none opacity-0"
        }`}
      />

      <aside
        id="general-conversation-history"
        aria-label="Conversation history"
        aria-hidden={!open}
        inert={!open}
        className={`fixed inset-y-0 right-0 z-50 flex w-[min(88vw,340px)] flex-col border-l border-[#E5E3DE] bg-white shadow-2xl transition-transform duration-300 ease-out sm:inset-y-4 sm:right-4 sm:rounded-xl sm:border ${
          open
            ? "translate-x-0 sm:translate-x-0"
            : "translate-x-full sm:translate-x-[calc(100%+1.5rem)]"
        }`}
      >
        <div className="shrink-0 border-b border-[#E5E3DE]">
          <div className="flex items-center justify-between gap-2 px-4 pt-3.5">
            <div className="flex items-center gap-2">
              <p className="type-overline text-[#6C747B]">CONVERSATIONS</p>

              {totalConversations > 0 && (
                <span className="font-mono text-[10px] tabular-nums text-[#8D969F]">
                  {totalConversations}
                </span>
              )}
            </div>

            <button
              ref={closeButtonRef}
              type="button"
              onClick={handleClose}
              tabIndex={open ? 0 : -1}
              aria-label="Close conversation history"
              title="Close"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6C747B] transition-colors hover:bg-[#F4F2ED] hover:text-[#24272C] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9A477]"
            >
              <X size={16} />
            </button>
          </div>

          <div className="px-4 pt-3">
            <div className="relative">
              <Search
                size={14}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8D969F]"
              />

              <label htmlFor="general-history-search" className="sr-only">
                Search conversations
              </label>

              <input
                id="general-history-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search conversations"
                className={`${inputClassName} pl-9`}
              />
            </div>
          </div>

          <form action={createAction} className="px-4 pb-3.5 pt-2.5">
            <button
              type="submit"
              disabled={creating}
              className={`${primaryButtonClassName} w-full`}
            >
              {creating ? (
                <LoaderCircle size={14} className="animate-spin" />
              ) : (
                <MessageSquarePlus size={14} />
              )}
              {creating ? "Creating…" : "New conversation"}
            </button>

            {createState.status === "error" && (
              <p role="alert" className="mt-2 text-[11px] text-[#A04444]">
                {createState.message}
              </p>
            )}
          </form>
        </div>

        {conversations.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 px-5 py-10 text-center">
            <span className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E5E3DE] bg-[#F4F2ED] text-[#8D969F]">
              <MessagesSquare size={16} aria-hidden="true" />
            </span>
            <p className="text-[12px] font-medium text-[#24272C]">
              No conversations yet
            </p>
            <p className="type-caption text-[#6C747B]">
              Start a thread to keep your questions and answers together.
            </p>
          </div>
        ) : visibleConversations.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 px-5 py-10 text-center">
            <span className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E5E3DE] bg-[#F4F2ED] text-[#8D969F]">
              <Search size={16} aria-hidden="true" />
            </span>
            <p className="text-[12px] font-medium text-[#24272C]">No matches</p>
            <p className="type-caption text-[#6C747B]">
              No conversations match “{query.trim()}”.
            </p>
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <nav aria-label="General Assistant conversations">
              <ul className="divide-y divide-[#E5E3DE]">
                {visibleConversations.map((conversation) => (
                  <HistoryConversationItem
                    key={conversation.id}
                    conversation={conversation}
                    active={conversation.id === selectedConversationId}
                    onNavigate={handleClose}
                  />
                ))}
              </ul>
            </nav>

            {totalConversations > visibleConversations.length && (
              <div className="border-t border-[#E5E3DE] px-4 py-2.5 text-[11px] text-[#6C747B]">
                Showing {visibleConversations.length} of {totalConversations}{" "}
                conversations
              </div>
            )}
          </div>
        )}
      </aside>
    </>
  );
}
