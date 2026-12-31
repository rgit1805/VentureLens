"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, RotateCcw, Send } from "lucide-react";

import { submitConversationMessageAction } from "@/app/workspace/actions";
import {
  initialConversationTurnState,
  type ConversationTurnState,
} from "@/lib/action-state";

import {
  clearResearchWelcomeHandoff,
  readResearchWelcomeHandoff,
  type ResearchWelcomeHandoff,
} from "./research-welcome-experience";

const MAX_QUESTION_LENGTH = 2000;

function generateRequestId(): string {
  return crypto.randomUUID();
}

export function MessageComposer({
  startupId,
  conversationId,
  hasActiveTurn,
  hasExpiredTurn,
  isFreshConversation = false,
}: {
  startupId: string;
  conversationId: string;
  hasActiveTurn: boolean;
  hasExpiredTurn: boolean;
  isFreshConversation?: boolean;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);

  const [initialHandoff] = useState<ResearchWelcomeHandoff | null>(() =>
    readResearchWelcomeHandoff(startupId)
  );

  const [question, setQuestion] = useState<string>(
    () => initialHandoff?.question ?? ""
  );
  const [clientRequestId, setClientRequestId] = useState<string>(
    () => initialHandoff?.clientRequestId ?? generateRequestId()
  );
  const [ambiguousLocked, setAmbiguousLocked] = useState(false);
  const [confirmedFailure, setConfirmedFailure] = useState(false);

  async function handleSubmit(
    prev: ConversationTurnState,
    formData: FormData
  ): Promise<ConversationTurnState> {
    const result = await submitConversationMessageAction(prev, formData);

    if (result.status === "submitted") {
      setQuestion("");
      setClientRequestId(generateRequestId());
      setAmbiguousLocked(false);
      setConfirmedFailure(false);
      router.refresh();
      return result;
    }

    if (result.status !== "error") {
      return result;
    }

    // Preserve exact question and clientRequestId on errors.
    setQuestion(result.question);
    setClientRequestId(result.clientRequestId || generateRequestId());

    if (result.httpStatus === undefined || result.httpStatus === 503) {
      setAmbiguousLocked(true);
      setConfirmedFailure(false);
      router.refresh();
      return result;
    }

    if (result.httpStatus === 409) {
      const isFailedReplay = result.message
        .toLowerCase()
        .includes("previously failed");
      setConfirmedFailure(isFailedReplay);
      setAmbiguousLocked(isFailedReplay);
      router.refresh();
      return result;
    }

    setAmbiguousLocked(false);
    setConfirmedFailure(false);
    return result;
  }

  const [state, formAction, pending] = useActionState(
    handleSubmit,
    initialConversationTurnState
  );

  function handleStartNewAttempt() {
    setClientRequestId(generateRequestId());
    setAmbiguousLocked(false);
    setConfirmedFailure(false);
  }

  const handoffHandledRef = useRef(false);
  useEffect(() => {
    if (handoffHandledRef.current) return;
    handoffHandledRef.current = true;

    if (!initialHandoff) return;

    clearResearchWelcomeHandoff();

    if (isFreshConversation) {
      formRef.current?.requestSubmit();
    }
  }, [initialHandoff, isFreshConversation]);

  return (
    <form
      ref={formRef}
      action={formAction}
      className="shrink-0 border-t border-[#E5E3DE] bg-[#FCFCFB] px-4 pb-4 pt-3.5 sm:px-6"
    >
      <input type="hidden" name="startupId" value={startupId} />
      <input type="hidden" name="conversationId" value={conversationId} />
      <input type="hidden" name="clientRequestId" value={clientRequestId} />

      <div className="mx-auto w-full max-w-[820px]">
        {hasExpiredTurn && (
          <p
            role="status"
            className="mb-3 rounded-lg border border-[#C28B3C]/40 bg-[#C28B3C]/[0.06] px-3 py-2 text-[12px] text-[#8A6420]"
          >
            The previous response timed out before completing. Submitting a new
            question will mark it as failed and start a fresh investigation
            turn.
          </p>
        )}

        {ambiguousLocked && (
          <div
            role="alert"
            className="mb-3 rounded-lg border border-[#C65D5D]/35 bg-[#C65D5D]/[0.06] px-3 py-2.5 text-[12px] text-[#A04444]"
          >
            <p className="font-medium">
              {confirmedFailure
                ? "This request previously failed."
                : "Delivery status unconfirmed."}
            </p>
            <p className="mt-0.5 text-[#6C747B]">
              {confirmedFailure
                ? "To run the question again, start a new attempt below."
                : "The question and request identifier are preserved so retrying will not duplicate work."}
            </p>
          </div>
        )}

        <div className="rounded-2xl border border-[#E5E3DE] bg-white p-2.5 shadow-[0_1px_2px_rgba(16,17,19,0.04),0_12px_32px_-18px_rgba(16,17,19,0.18)] transition-colors focus-within:border-[#C9A477] focus-within:ring-2 focus-within:ring-[#C9A477]/20">
          <label htmlFor="conversation-question" className="sr-only">
            Follow-up question
          </label>

          <textarea
            id="conversation-question"
            name="question"
            rows={2}
            required
            maxLength={MAX_QUESTION_LENGTH}
            readOnly={ambiguousLocked}
            disabled={pending}
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                if (
                  !pending &&
                  !hasActiveTurn &&
                  !confirmedFailure &&
                  question.trim()
                ) {
                  formRef.current?.requestSubmit();
                }
              }
            }}
            placeholder="Ask a follow-up question grounded in this company's documents…"
            className={`w-full resize-y border-0 bg-transparent px-2 py-1.5 text-[14px] leading-relaxed placeholder:text-[#8D969F] focus:outline-none ${
              ambiguousLocked ? "text-[#6C747B]" : "text-[#111315]"
            }`}
          />

          <div className="mt-1 flex flex-wrap items-center justify-between gap-2 px-1">
            <span className="font-mono text-[10px] tabular-nums text-[#8D969F]">
              {question.length}/{MAX_QUESTION_LENGTH}
            </span>

            <div className="flex items-center gap-2">
              {(ambiguousLocked || confirmedFailure) && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={handleStartNewAttempt}
                  className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-[#E5E3DE] bg-white px-3.5 text-[12px] font-medium text-[#24272C] transition-colors hover:bg-[#F4F2ED] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#24272C] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <RotateCcw size={13} />
                  {confirmedFailure
                    ? "Retry with new request"
                    : "Discard & write new question"}
                </button>
              )}

              {!confirmedFailure && (
                <button
                  type="submit"
                  disabled={pending || hasActiveTurn || !question.trim()}
                  className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-[#111315] px-4 text-[12px] font-medium text-[#F4F2ED] transition-colors hover:bg-[#24272C] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9A477] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {pending ? (
                    <LoaderCircle size={14} className="animate-spin" />
                  ) : (
                    <Send size={14} />
                  )}
                  {pending
                    ? "Researching…"
                    : ambiguousLocked
                      ? "Retry same request"
                      : hasActiveTurn
                        ? "Waiting for response…"
                        : "Send question"}
                </button>
              )}
            </div>
          </div>
        </div>

        {state.status === "error" && !ambiguousLocked && (
          <p role="alert" className="mt-2 text-[12px] text-[#A04444]">
            {state.message}
          </p>
        )}

        <p className="mt-1.5 hidden px-1 text-[11px] text-[#8D969F] sm:block">
          Enter to send · Shift+Enter for new line
        </p>
      </div>
    </form>
  );
}
