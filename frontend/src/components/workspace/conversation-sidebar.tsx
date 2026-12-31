"use client";

import { useActionState, useEffect } from "react";
import Link from "next/link";
import { LoaderCircle, MessageSquarePlus, X } from "lucide-react";

import { createConversationAction } from "@/app/workspace/actions";
import { initialFormState } from "@/lib/action-state";
import type { Conversation } from "@/lib/api";
import { formatDate } from "@/lib/format";

import { primaryButtonClassName } from "./ui";

export function ConversationSidebar({
  startupId,
  conversations,
  totalConversations,
  selectedConversationId,
  open,
  onClose,
}: {
  startupId: string;
  conversations: Conversation[];
  totalConversations: number;
  selectedConversationId?: string;
  open: boolean;
  onClose: () => void;
}) {
  const [createState, createAction, creating] = useActionState(
    createConversationAction,
    initialFormState
  );

  useEffect(() => {
    if (!open) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  return (
    <>
      <button
        type="button"
        aria-label="Close research history"
        tabIndex={open ? 0 : -1}
        onClick={onClose}
        className={`fixed inset-0 z-40 bg-[#101113]/50 backdrop-blur-[2px] transition-opacity duration-200 ${
          open
            ? "pointer-events-auto opacity-100"
            : "pointer-events-none opacity-0"
        }`}
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Research conversation history"
        aria-hidden={!open}
        className={`fixed inset-y-0 right-0 z-50 flex w-[min(92vw,340px)] flex-col border-l border-[#E5E3DE] bg-white shadow-2xl transition-transform duration-250 ease-out ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between border-b border-[#E5E3DE] px-4 py-4">
          <p className="type-overline text-[#6C747B]">RESEARCH HISTORY</p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close history drawer"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6C747B] transition-colors hover:bg-[#F4F2ED] hover:text-[#111315]"
          >
            <X size={16} />
          </button>
        </div>

        <div className="border-b border-[#E5E3DE] px-4 py-3.5">
          <form action={createAction}>
            <input type="hidden" name="startupId" value={startupId} />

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
              {creating ? "Creating…" : "New Research"}
            </button>

            {createState.status === "error" && (
              <p role="alert" className="mt-2 text-[11px] text-[#A04444]">
                {createState.message}
              </p>
            )}
          </form>
        </div>

        {conversations.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <p className="text-[12px] font-medium text-[#24272C]">
              No research conversations yet
            </p>
            <p className="mt-1 type-caption text-[#6C747B]">
              Start a thread to keep follow-up questions and citations together.
            </p>
          </div>
        ) : (
          <nav
            aria-label="Research conversations"
            className="min-h-0 flex-1 overflow-y-auto"
          >
            <ul className="divide-y divide-[#E5E3DE]">
              {conversations.map((conversation) => {
                const active = conversation.id === selectedConversationId;

                return (
                  <li key={conversation.id}>
                    <Link
                      href={`/workspace/startups/${startupId}/research?conversation=${encodeURIComponent(conversation.id)}`}
                      onClick={onClose}
                      aria-current={active ? "page" : undefined}
                      className={`relative block px-4 py-3.5 transition-colors ${
                        active
                          ? "bg-[#F4F2ED] text-[#111315]"
                          : "text-[#24272C] hover:bg-[#F4F2ED]/60"
                      }`}
                    >
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute bottom-2 left-0 top-2 w-[2px] rounded-full bg-[#C9A477]"
                        />
                      )}

                      <div className="flex items-start justify-between gap-2">
                        <p className="min-w-0 truncate text-[12px] font-medium">
                          {conversation.title}
                        </p>

                        {conversation.has_active_turn && (
                          <span
                            title="Response generating"
                            aria-label="Response generating"
                            className="mt-1 h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-[#C9A477]"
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

                      <p className="mt-1 type-caption text-[#6C747B]">
                        <span className="tabular-nums">
                          {conversation.message_count}{" "}
                          {conversation.message_count === 1
                            ? "message"
                            : "messages"}
                        </span>
                        {" · "}
                        {formatDate(conversation.updated_at)}
                      </p>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}

        {totalConversations > conversations.length && (
          <div className="border-t border-[#E5E3DE] px-4 py-2.5 text-[11px] text-[#6C747B]">
            Showing {conversations.length} of {totalConversations} conversations
          </div>
        )}
      </aside>
    </>
  );
}
