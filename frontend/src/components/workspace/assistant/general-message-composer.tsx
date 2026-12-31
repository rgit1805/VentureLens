"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, RotateCcw, Send } from "lucide-react";

import { submitGeneralMessageAction } from "@/app/workspace/assistant/actions";
import {
  initialGeneralConversationTurnState,
  type GeneralConversationTurnState,
} from "@/lib/action-state";

import {
  clearWelcomeHandoff,
  readWelcomeHandoff,
  type WelcomeHandoff,
} from "./general-welcome-experience";

const MAX_MESSAGE_LENGTH = 4000;

function generateRequestId(): string {
  return crypto.randomUUID();
}

function formatRetryAfter(seconds: number | undefined): string | null {
  if (seconds === undefined || seconds <= 0) {
    return null;
  }

  if (seconds < 60) {
    return `Please try again in about ${seconds} ${seconds === 1 ? "second" : "seconds"}.`;
  }

  const minutes = Math.ceil(seconds / 60);
  return `Please try again in about ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;
}

export function GeneralMessageComposer({
  conversationId,
  hasActiveTurn,
  hasExpiredTurn,
  isFreshConversation,
}: {
  conversationId: string;
  hasActiveTurn: boolean;
  hasExpiredTurn: boolean;
  isFreshConversation: boolean;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);

  // A first message typed on the welcome screen is handed off here so the
  // brand-new conversation submits it once, reusing the request id generated
  // at the welcome step (no second identifier, no duplicated work). The
  // handoff is captured once in a lazy initializer (client-only, since the
  // handoff is written from the browser) so the initial field values already
  // carry the handed-off message and request id.
  const [initialHandoff] = useState<WelcomeHandoff | null>(() =>
    readWelcomeHandoff()
  );

  const [content, setContent] = useState<string>(
    () => initialHandoff?.content ?? ""
  );
  const [clientRequestId, setClientRequestId] = useState<string>(
    () => initialHandoff?.clientRequestId ?? generateRequestId()
  );
  const [ambiguousLocked, setAmbiguousLocked] = useState(false);
  const [confirmedFailure, setConfirmedFailure] = useState(false);

  async function handleSubmit(
    prev: GeneralConversationTurnState,
    formData: FormData
  ): Promise<GeneralConversationTurnState> {
    const result = await submitGeneralMessageAction(prev, formData);

    if (result.status === "submitted") {
      setContent("");
      setClientRequestId(generateRequestId());
      setAmbiguousLocked(false);
      setConfirmedFailure(false);
      router.refresh();
      return result;
    }

    if (result.status !== "error") {
      return result;
    }

    // Preserve exact message and request ID across all recoverable failures.
    setContent(result.content);
    setClientRequestId(result.clientRequestId || generateRequestId());

    if (result.httpStatus === undefined || result.httpStatus === 503) {
      setAmbiguousLocked(true);
      setConfirmedFailure(false);
      router.refresh();
      return result;
    }

    if (result.httpStatus === 409) {
      // A previously failed attempt requires a new request identifier; every
      // other 409 (active turn, pending duplicate, idempotency conflict) keeps
      // the same identifier so retrying cannot duplicate work.
      const isFailedReplay = result.code === "failed_replay";
      setConfirmedFailure(isFailedReplay);
      setAmbiguousLocked(isFailedReplay);
      router.refresh();
      return result;
    }

    // 429 (rate limit), 404, and 422 keep the draft editable and do not lock.
    setAmbiguousLocked(false);
    setConfirmedFailure(false);
    return result;
  }

  const [state, formAction, pending] = useActionState(
    handleSubmit,
    initialGeneralConversationTurnState
  );

  function handleStartNewAttempt() {
    setClientRequestId(generateRequestId());
    setAmbiguousLocked(false);
    setConfirmedFailure(false);
  }

  // Consume the welcome handoff once: clear it (so a reload cannot resend)
  // and, for the freshly created conversation, submit the handed-off message
  // automatically. No state is set here, so this stays a pure side effect.
  const handoffHandledRef = useRef(false);
  useEffect(() => {
    if (handoffHandledRef.current) {
      return;
    }
    handoffHandledRef.current = true;

    if (!initialHandoff) {
      return;
    }

    clearWelcomeHandoff();

    if (isFreshConversation) {
      formRef.current?.requestSubmit();
    }
  }, [initialHandoff, isFreshConversation]);

  const retryHint =
    state.status === "error" && state.httpStatus === 429
      ? formatRetryAfter(state.retryAfterSeconds)
      : null;

  const sendLabel = pending
    ? "Thinking…"
    : ambiguousLocked
      ? "Retry same request"
      : hasActiveTurn
        ? "Waiting for response…"
        : "Send message";

  return (
    <form
      ref={formRef}
      action={formAction}
      className="shrink-0 border-t border-[#E5E3DE] px-4 pb-4 pt-4 sm:px-6 sm:pb-5"
    >
      <input type="hidden" name="conversationId" value={conversationId} />
      <input type="hidden" name="clientRequestId" value={clientRequestId} />

      <div className="mx-auto w-full max-w-[800px]">
        {hasExpiredTurn && (
          <p
            role="status"
            className="mb-3 rounded-lg border border-[#C28B3C]/40 bg-[#C28B3C]/[0.06] px-3 py-2 text-[12px] text-[#8A6420]"
          >
            The previous response timed out before completing. Sending a new
            message will mark it as failed and start a fresh turn.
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
                ? "Start a new attempt below to send the message again."
                : "Your message and request identifier are preserved so retrying will not duplicate work."}
            </p>
          </div>
        )}

        <div className="rounded-2xl border border-[#E5E3DE] bg-white p-3 shadow-[0_1px_2px_rgba(16,17,19,0.04),0_12px_32px_-18px_rgba(16,17,19,0.18)] transition-colors focus-within:border-[#C9A477] focus-within:ring-2 focus-within:ring-[#C9A477]/20">
          <label htmlFor="general-message-input" className="sr-only">
            Message
          </label>

          <textarea
            id="general-message-input"
            name="content"
            rows={3}
            required
            maxLength={MAX_MESSAGE_LENGTH}
            readOnly={ambiguousLocked}
            disabled={pending}
            value={content}
            onChange={(event) => setContent(event.target.value)}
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
                  content.trim()
                ) {
                  formRef.current?.requestSubmit();
                }
              }
            }}
            placeholder="Ask anything — strategy, finance concepts, technical questions, or writing help."
            className={`w-full resize-y border-0 bg-transparent px-2 py-1.5 text-[14px] leading-relaxed placeholder:text-[#8D969F] focus:outline-none ${
              ambiguousLocked ? "text-[#6C747B]" : "text-[#101113]"
            }`}
          />

          <div className="mt-1 flex flex-wrap items-center justify-between gap-2 px-1">
            <span className="font-mono text-[10px] tabular-nums text-[#8D969F]">
              {content.length}/{MAX_MESSAGE_LENGTH}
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
                    : "Discard & write new message"}
                </button>
              )}

              {!confirmedFailure && (
                <button
                  type="submit"
                  disabled={pending || hasActiveTurn || !content.trim()}
                  className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-[#111315] px-4 text-[12px] font-medium text-[#F4F2ED] transition-colors hover:bg-[#24272C] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9A477] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {pending ? (
                    <LoaderCircle size={14} className="animate-spin" />
                  ) : (
                    <Send size={14} />
                  )}
                  {sendLabel}
                </button>
              )}
            </div>
          </div>
        </div>

        {state.status === "error" && !ambiguousLocked && (
          <div
            role="alert"
            className={`mt-2 rounded-lg border px-3 py-2 text-[12px] ${
              state.httpStatus === 429
                ? "border-[#C28B3C]/40 bg-[#C28B3C]/[0.06] text-[#8A6420]"
                : "border-[#C65D5D]/35 bg-[#C65D5D]/[0.06] text-[#A04444]"
            }`}
          >
            <p>{state.message}</p>
            {retryHint && <p className="mt-0.5 text-[#6C747B]">{retryHint}</p>}
          </div>
        )}

        <p className="mt-2 hidden px-1 text-[11px] text-[#8D969F] sm:block">
          Enter to send · Shift+Enter for new line
        </p>
      </div>
    </form>
  );
}
