"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { ArrowDown, LoaderCircle } from "lucide-react";

import type { GeneralMessageResponse } from "@/lib/api";
import { formatDate } from "@/lib/format";

import { secondaryButtonClassName } from "../ui";

// Readable, centered conversation column (~760–800px).
const MESSAGE_COLUMN = "mx-auto w-full max-w-[800px]";

// Distance (px) from the bottom within which the view is treated as following.
const NEAR_BOTTOM_THRESHOLD = 96;

// useLayoutEffect avoids a visible jump when a conversation opens; it falls
// back to useEffect during the server render so SSR stays warning-free.
const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

function MessageStatusLabel({ status }: { status: string }) {
  if (status === "completed") {
    return null;
  }

  const label = status === "pending" ? "Sending…" : "Failed";
  const tone = status === "pending" ? "text-[#8A6420]" : "text-[#A04444]";

  return <span className={`text-[11px] font-medium ${tone}`}>{label}</span>;
}

function UserMessageItem({ message }: { message: GeneralMessageResponse }) {
  return (
    <div className={`flex flex-col items-end ${MESSAGE_COLUMN}`}>
      <article className="max-w-[min(100%,34rem)] rounded-2xl rounded-br-md bg-[#111315] px-4 py-3 text-[#F4F2ED]">
        <p className="whitespace-pre-wrap break-words text-[14px] leading-relaxed">
          {message.content}
        </p>
      </article>

      <div className="mt-1.5 flex items-center gap-2 pr-1">
        <MessageStatusLabel status={message.status} />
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

function AssistantMessageItem({
  message,
}: {
  message: GeneralMessageResponse;
}) {
  return (
    <div className={`flex flex-col items-start ${MESSAGE_COLUMN}`}>
      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="h-1.5 w-1.5 rounded-full bg-[#C9A477]"
        />
        <span className="type-overline text-[#6C747B]">ASSISTANT</span>
        <span className="type-caption text-[#8D969F]">
          {formatDate(message.created_at)}
        </span>
      </div>

      <div className="mt-2 w-full border-l-2 border-[#C9A477]/45 pl-4">
        <p className="max-w-[72ch] whitespace-pre-wrap break-words text-[14.5px] leading-[1.8] text-[#24272C]">
          {message.content}
        </p>
      </div>
    </div>
  );
}

function GeneratingIndicator() {
  return (
    <div
      role="status"
      className={`flex items-center gap-2.5 ${MESSAGE_COLUMN}`}
    >
      <span aria-hidden="true" className="flex items-center gap-1">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#C9A477]" />
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#C9A477] [animation-delay:150ms]" />
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#C9A477] [animation-delay:300ms]" />
      </span>
      <span className="type-caption text-[#8D969F]">Generating response…</span>
    </div>
  );
}

export function GeneralMessageTimeline({
  messages,
  hasActiveTurn,
  hasMore,
  loadingEarlier,
  paginationError,
  onLoadEarlier,
}: {
  messages: GeneralMessageResponse[];
  hasActiveTurn: boolean;
  hasMore: boolean;
  loadingEarlier: boolean;
  paginationError: string | null;
  onLoadEarlier: () => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);
  const didInitRef = useRef(false);
  const prevFirstIdRef = useRef<string | null>(null);
  const prevLastIdRef = useRef<string | null>(null);
  const prevScrollHeightRef = useRef(0);
  const prevActiveTurnRef = useRef(hasActiveTurn);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;

    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distance <= NEAR_BOTTOM_THRESHOLD;
    isNearBottomRef.current = nearBottom;
    setShowJumpToLatest(!nearBottom);
  }, []);

  const scrollToLatest = useCallback((smooth: boolean) => {
    const el = scrollRef.current;
    if (!el) return;

    isNearBottomRef.current = true;
    setShowJumpToLatest(false);

    if (smooth) {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    } else {
      el.scrollTop = el.scrollHeight;
    }
  }, []);

  useIsomorphicLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const firstId = messages[0]?.id ?? null;
    const lastId = messages[messages.length - 1]?.id ?? null;
    const firstChanged = firstId !== prevFirstIdRef.current;
    const lastChanged = lastId !== prevLastIdRef.current;
    const turnStarted = hasActiveTurn && !prevActiveTurnRef.current;

    if (!didInitRef.current) {
      // Opening a conversation: land on the latest message immediately.
      didInitRef.current = true;
      el.scrollTop = el.scrollHeight;
      isNearBottomRef.current = true;
      setShowJumpToLatest(false);
    } else if (firstChanged && !lastChanged) {
      // Older messages were prepended: shift scrollTop by the added height so
      // the viewport stays anchored on the message the reader is looking at.
      const addedHeight = el.scrollHeight - prevScrollHeightRef.current;
      if (addedHeight !== 0) {
        el.scrollTop += addedHeight;
      }
    } else if ((lastChanged || turnStarted) && isNearBottomRef.current) {
      // New content while following: keep the latest message in view.
      el.scrollTop = el.scrollHeight;
    }

    prevFirstIdRef.current = firstId;
    prevLastIdRef.current = lastId;
    prevActiveTurnRef.current = hasActiveTurn;
    prevScrollHeightRef.current = el.scrollHeight;
  });

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
      >
        {hasMore && (
          <div className="flex flex-col items-center gap-2 border-b border-[#E5E3DE] px-4 py-3 sm:px-6">
            <button
              type="button"
              onClick={onLoadEarlier}
              disabled={loadingEarlier}
              className={secondaryButtonClassName}
            >
              {loadingEarlier && (
                <LoaderCircle size={13} className="animate-spin" />
              )}
              {loadingEarlier ? "Loading…" : "Load earlier messages"}
            </button>

            {paginationError && (
              <p role="alert" className="text-[12px] text-[#A04444]">
                {paginationError}
              </p>
            )}
          </div>
        )}

        <div
          role="log"
          aria-live="polite"
          aria-label="Conversation messages"
          className="flex flex-col gap-6 px-4 py-6 sm:gap-7 sm:px-6 sm:py-7"
        >
          {messages.length === 0 ? (
            hasActiveTurn ? null : (
              <p className={`text-center type-body-sm text-[#6C747B] ${MESSAGE_COLUMN}`}>
                No messages yet. Send a message to begin.
              </p>
            )
          ) : (
            messages.map((message) =>
              message.role === "user" ? (
                <UserMessageItem key={message.id} message={message} />
              ) : (
                <AssistantMessageItem key={message.id} message={message} />
              )
            )
          )}

          {hasActiveTurn && <GeneratingIndicator />}
        </div>
      </div>

      {showJumpToLatest && (
        <button
          type="button"
          onClick={() => scrollToLatest(true)}
          aria-label="Jump to latest message"
          className="absolute bottom-4 left-1/2 z-10 inline-flex h-9 -translate-x-1/2 items-center gap-1.5 rounded-full border border-[#E5E3DE] bg-white px-3.5 text-[12px] font-medium text-[#24272C] shadow-[0_1px_2px_rgba(16,17,19,0.06),0_10px_24px_-12px_rgba(16,17,19,0.28)] transition-colors hover:bg-[#F4F2ED] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9A477]"
        >
          <ArrowDown size={14} />
          Latest
        </button>
      )}
    </div>
  );
}
