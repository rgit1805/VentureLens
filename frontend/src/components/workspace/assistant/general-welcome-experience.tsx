"use client";

import { useActionState, useRef, useState } from "react";
import { LoaderCircle, Send } from "lucide-react";

import { createGeneralConversationAction } from "@/app/workspace/assistant/actions";
import { initialFormState, type FormState } from "@/lib/action-state";

const MAX_MESSAGE_LENGTH = 4000;

/* ------------------------------------------------------------------ *
 * Welcome handoff.
 *
 * The create Server Action performs a server-side redirect and the create
 * API accepts only a title, so a first message typed on the welcome screen
 * cannot be created and submitted in a single action call. To send it
 * without a second interaction or a second request identifier, the welcome
 * composer writes the message plus ONE client request id to sessionStorage
 * before invoking the existing create action. The freshly created
 * conversation then reads the handoff and submits the message once using
 * the SAME request id (idempotency keeps retries from duplicating work).
 *
 * The payload is small, versioned, and time-bounded so a stale entry can
 * never leak into an unrelated conversation.
 * ------------------------------------------------------------------ */

export const WELCOME_HANDOFF_KEY = "vl:assistant:welcome-handoff:v1";
const WELCOME_HANDOFF_VERSION = 1;
const WELCOME_HANDOFF_TTL_MS = 5 * 60 * 1000;

export type WelcomeHandoff = {
  version: number;
  content: string;
  clientRequestId: string;
  createdAt: number;
};

export function writeWelcomeHandoff(payload: WelcomeHandoff): void {
  try {
    window.sessionStorage.setItem(
      WELCOME_HANDOFF_KEY,
      JSON.stringify(payload)
    );
  } catch {
    // sessionStorage may be unavailable (private mode / disabled). The
    // conversation is still created; only the auto-send is skipped.
  }
}

export function readWelcomeHandoff(): WelcomeHandoff | null {
  try {
    const raw = window.sessionStorage.getItem(WELCOME_HANDOFF_KEY);
    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw) as Partial<WelcomeHandoff>;
    if (
      parsed.version !== WELCOME_HANDOFF_VERSION ||
      typeof parsed.content !== "string" ||
      !parsed.content.trim() ||
      typeof parsed.clientRequestId !== "string" ||
      typeof parsed.createdAt !== "number" ||
      Date.now() - parsed.createdAt > WELCOME_HANDOFF_TTL_MS
    ) {
      return null;
    }

    return {
      version: WELCOME_HANDOFF_VERSION,
      content: parsed.content,
      clientRequestId: parsed.clientRequestId,
      createdAt: parsed.createdAt,
    };
  } catch {
    return null;
  }
}

export function clearWelcomeHandoff(): void {
  try {
    window.sessionStorage.removeItem(WELCOME_HANDOFF_KEY);
  } catch {
    // Ignore: nothing to clean up when storage is unavailable.
  }
}

// Three capabilities, presented as plain text (no illustrations or icons).
const CAPABILITIES: { title: string; description: string }[] = [
  {
    title: "Explore",
    description: "Ask questions and understand new concepts.",
  },
  {
    title: "Analyze",
    description: "Compare information and discover insights.",
  },
  {
    title: "Create",
    description: "Summarize, brainstorm and develop ideas.",
  },
];

// Small contextual chips that seed the composer with a concrete question.
const SUGGESTED_PROMPTS: { label: string; prompt: string }[] = [
  {
    label: "Explain an investment thesis",
    prompt: "Explain a venture capital investment thesis.",
  },
  {
    label: "Understand startup valuation",
    prompt: "Help me understand startup valuation.",
  },
  {
    label: "Compare business models",
    prompt: "Compare two different business models.",
  },
  {
    label: "Draft an investor update",
    prompt: "Help me prepare an investor update.",
  },
];

export function GeneralWelcomeExperience() {
  const formRef = useRef<HTMLFormElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [content, setContent] = useState("");

  async function handleCreate(
    _prev: FormState,
    formData: FormData
  ): Promise<FormState> {
    const raw = formData.get("content");
    const value = typeof raw === "string" ? raw.trim() : "";

    if (!value) {
      return { status: "error", message: "Enter a message to send." };
    }

    if (value.length > MAX_MESSAGE_LENGTH) {
      return {
        status: "error",
        message: "Messages must be 4,000 characters or fewer.",
      };
    }

    // 1. One request identifier for this logical submission.
    const clientRequestId = crypto.randomUUID();

    // 2. Persist the handoff before creating the conversation so the new
    //    thread can submit the message once it renders.
    writeWelcomeHandoff({
      version: WELCOME_HANDOFF_VERSION,
      content: value,
      clientRequestId,
      createdAt: Date.now(),
    });

    // 3. Reuse the existing create Server Action (redirects on success).
    const result = await createGeneralConversationAction(
      initialFormState,
      new FormData()
    );

    // Reached only when creation did not redirect (i.e. an error): discard
    // the handoff so a retry starts a fresh attempt.
    if (result && result.status === "error") {
      clearWelcomeHandoff();
      return result;
    }

    return initialFormState;
  }

  const [state, formAction, pending] = useActionState(
    handleCreate,
    initialFormState
  );

  function applySuggestion(prompt: string) {
    setContent(prompt);
    const textarea = textareaRef.current;
    if (textarea) {
      textarea.focus();
      textarea.setSelectionRange(prompt.length, prompt.length);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-[800px] flex-col items-center gap-6 px-1 pb-6 pt-3 sm:gap-7 sm:pt-5">
      <div className="flex w-full flex-col items-center text-center">
        <span className="type-overline text-[#6C747B]">ASK ANYTHING</span>

        <p className="mt-2.5 max-w-[560px] font-editorial text-[clamp(1.3rem,2.2vw,1.75rem)] leading-snug tracking-[-0.02em] text-[#101113]">
          Your space to explore ideas, understand complex topics and make
          informed decisions.
        </p>

        <div className="mt-6 grid w-full max-w-[720px] gap-x-8 gap-y-4 sm:grid-cols-3">
          {CAPABILITIES.map(({ title, description }) => (
            <div
              key={title}
              className="flex flex-col items-center gap-1 text-center"
            >
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-[#C9A477]"
              />
              <p className="text-[13px] font-semibold text-[#101113]">
                {title}
              </p>
              <p className="max-w-[210px] text-[12px] leading-relaxed text-[#6C747B]">
                {description}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="flex w-full flex-col gap-3">
        <div className="w-full">
          <form
            ref={formRef}
            action={formAction}
            className="rounded-2xl border border-[#E5E3DE] bg-white p-2.5 shadow-[0_1px_2px_rgba(16,17,19,0.04),0_12px_32px_-18px_rgba(16,17,19,0.18)] transition-colors focus-within:border-[#C9A477] focus-within:ring-2 focus-within:ring-[#C9A477]/20"
          >
            <label htmlFor="welcome-message-input" className="sr-only">
              Message
            </label>

            <textarea
              ref={textareaRef}
              id="welcome-message-input"
              name="content"
              rows={2}
              required
              maxLength={MAX_MESSAGE_LENGTH}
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
                  if (!pending && content.trim()) {
                    formRef.current?.requestSubmit();
                  }
                }
              }}
              placeholder="Ask anything…"
              className="w-full resize-none border-0 bg-transparent px-2 py-1.5 text-[14px] leading-relaxed text-[#101113] placeholder:text-[#8D969F] focus:outline-none"
            />

            <div className="mt-1 flex items-center justify-between gap-3 px-1">
              <span className="font-mono text-[10px] tabular-nums text-[#8D969F]">
                {content.length}/{MAX_MESSAGE_LENGTH}
              </span>

              <div className="flex items-center gap-3">
                <span className="hidden text-[11px] text-[#8D969F] sm:block">
                  Enter to send · Shift+Enter for new line
                </span>

                <button
                  type="submit"
                  disabled={pending || !content.trim()}
                  aria-label="Send message"
                  className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-[#111315] px-3.5 text-[12px] font-medium text-[#F4F2ED] transition-colors hover:bg-[#24272C] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9A477] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {pending ? (
                    <LoaderCircle size={15} className="animate-spin" />
                  ) : (
                    <Send size={15} />
                  )}
                </button>
              </div>
            </div>
          </form>

          {state.status === "error" && (
            <p role="alert" className="mt-2 text-center text-[12px] text-[#A04444]">
              {state.message}
            </p>
          )}
        </div>

        <div className="flex w-full flex-col items-center gap-2.5">
          <span className="type-overline text-[#8D969F]">SUGGESTED PROMPTS</span>

          <div className="flex flex-wrap justify-center gap-2">
            {SUGGESTED_PROMPTS.map(({ label, prompt }) => (
              <button
                key={label}
                type="button"
                onClick={() => applySuggestion(prompt)}
                className="rounded-full border border-[#E5E3DE] bg-white px-3.5 py-1.5 text-[12px] text-[#42474D] transition-colors hover:border-[#C9A477]/60 hover:bg-[#F4F2ED] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9A477]"
              >
                {label}
              </button>
            ))}
          </div>

          <p className="text-center text-[11px] text-[#8D969F]">
            This assistant answers general questions. It does not read startup
            documents or run cited research.
          </p>
        </div>
      </div>
    </div>
  );
}
