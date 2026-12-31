"use client";

import { useActionState, useState } from "react";
import { Check, LoaderCircle, Pencil, Trash2, X } from "lucide-react";

import {
  deleteConversationAction,
  renameConversationAction,
} from "@/app/workspace/actions";
import { initialFormState, type FormState } from "@/lib/action-state";
import type { Conversation } from "@/lib/api";

import {
  dangerButtonClassName,
  inputClassName,
  primaryButtonClassName,
  secondaryButtonClassName,
} from "./ui";

export function ConversationHeader({
  startupId,
  conversation,
}: {
  startupId: string;
  conversation: Conversation;
}) {
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(conversation.title);

  async function handleRename(
    prev: FormState,
    formData: FormData
  ): Promise<FormState> {
    const result = await renameConversationAction(prev, formData);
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
    deleteConversationAction,
    initialFormState
  );

  return (
    <div className="border-b border-[#E5E3DE] px-5 py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          {editing ? (
            <form action={renameAction} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="startupId" value={startupId} />
              <input
                type="hidden"
                name="conversationId"
                value={conversation.id}
              />

              <label htmlFor="conversation-title-input" className="sr-only">
                Conversation title
              </label>

              <input
                id="conversation-title-input"
                name="title"
                type="text"
                required
                maxLength={255}
                value={draftTitle}
                onChange={(event) => setDraftTitle(event.target.value)}
                className={`${inputClassName} max-w-[360px]`}
              />

              <button
                type="submit"
                disabled={renaming}
                className={primaryButtonClassName}
              >
                {renaming ? (
                  <LoaderCircle size={14} className="animate-spin" />
                ) : (
                  <Check size={14} />
                )}
                Save
              </button>

              <button
                type="button"
                onClick={() => {
                  setDraftTitle(conversation.title);
                  setEditing(false);
                }}
                className={secondaryButtonClassName}
              >
                <X size={14} />
                Cancel
              </button>
            </form>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="truncate text-[14px] font-semibold text-[#101113]">
                {conversation.title}
              </h2>

              {conversation.has_active_turn && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C28B3C]/40 px-2.5 py-0.5 text-[10px] font-medium text-[#8A6420]">
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#C28B3C]"
                  />
                  Generating…
                </span>
              )}

              {!conversation.has_active_turn && conversation.has_expired_turn && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C65D5D]/35 px-2.5 py-0.5 text-[10px] font-medium text-[#A04444]">
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-[#C65D5D]"
                  />
                  Previous turn timed out
                </span>
              )}
            </div>
          )}

          {renameState.status === "error" && (
            <p role="alert" className="mt-2 text-[12px] text-[#A04444]">
              {renameState.message}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {!editing && (
            <button
              type="button"
              onClick={() => {
                setDraftTitle(conversation.title);
                setEditing(true);
              }}
              className={secondaryButtonClassName}
            >
              <Pencil size={13} />
              Rename
            </button>
          )}

          <form action={deleteAction}>
            <input type="hidden" name="startupId" value={startupId} />
            <input
              type="hidden"
              name="conversationId"
              value={conversation.id}
            />

            <button
              type="submit"
              disabled={deleting}
              onClick={(event) => {
                const confirmed = window.confirm(
                  `Delete “${conversation.title}”? This will permanently remove all messages in this conversation.`
                );
                if (!confirmed) {
                  event.preventDefault();
                }
              }}
              className={dangerButtonClassName}
            >
              {deleting ? (
                <LoaderCircle size={13} className="animate-spin" />
              ) : (
                <Trash2 size={13} />
              )}
              Delete
            </button>
          </form>
        </div>
      </div>

      {deleteState.status === "error" && (
        <p role="alert" className="mt-2 text-[12px] text-[#A04444]">
          {deleteState.message}
        </p>
      )}
    </div>
  );
}
