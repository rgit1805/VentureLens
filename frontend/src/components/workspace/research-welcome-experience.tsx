"use client";

import { useActionState, useRef, useState } from "react";
import Link from "next/link";
import {
  FileSearch,
  LoaderCircle,
  Send,
  ShieldAlert,
  TrendingUp,
  Upload,
  Compass,
} from "lucide-react";

import { createConversationAction } from "@/app/workspace/actions";
import { initialFormState, type FormState } from "@/lib/action-state";
import type { Startup, StartupDocument } from "@/lib/api";

const MAX_QUESTION_LENGTH = 2000;

export const RESEARCH_WELCOME_HANDOFF_KEY = "vl:research:welcome-handoff:v1";
const HANDOFF_VERSION = 1;
const HANDOFF_TTL_MS = 5 * 60 * 1000;

export type ResearchWelcomeHandoff = {
  version: number;
  startupId: string;
  question: string;
  clientRequestId: string;
  createdAt: number;
};

export function writeResearchWelcomeHandoff(
  payload: ResearchWelcomeHandoff
): void {
  try {
    window.sessionStorage.setItem(
      RESEARCH_WELCOME_HANDOFF_KEY,
      JSON.stringify(payload)
    );
  } catch {
    // sessionStorage unavailable; conversation is still created.
  }
}

export function readResearchWelcomeHandoff(
  startupId: string
): ResearchWelcomeHandoff | null {
  try {
    const raw = window.sessionStorage.getItem(RESEARCH_WELCOME_HANDOFF_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<ResearchWelcomeHandoff>;
    if (
      parsed.version !== HANDOFF_VERSION ||
      parsed.startupId !== startupId ||
      typeof parsed.question !== "string" ||
      !parsed.question.trim() ||
      typeof parsed.clientRequestId !== "string" ||
      typeof parsed.createdAt !== "number" ||
      Date.now() - parsed.createdAt > HANDOFF_TTL_MS
    ) {
      return null;
    }

    return {
      version: HANDOFF_VERSION,
      startupId: parsed.startupId,
      question: parsed.question,
      clientRequestId: parsed.clientRequestId,
      createdAt: parsed.createdAt,
    };
  } catch {
    return null;
  }
}

export function clearResearchWelcomeHandoff(): void {
  try {
    window.sessionStorage.removeItem(RESEARCH_WELCOME_HANDOFF_KEY);
  } catch {
    // Ignore storage cleanup errors.
  }
}

const RESEARCH_PROMPTS = [
  {
    title: "Financial Performance",
    description: "Evaluate revenue, margins and financial health.",
    prompt:
      "Evaluate this company's financial performance, including revenue, margins, burn rate, and overall financial health based on the uploaded documents.",
    icon: TrendingUp,
  },
  {
    title: "Market Position",
    description: "Investigate market size and competition.",
    prompt:
      "Investigate the company's market size, target segment, competitive positioning, and differentiation based on the available evidence.",
    icon: Compass,
  },
  {
    title: "Risk Assessment",
    description: "Identify risks and evidence gaps.",
    prompt:
      "Identify key operational, financial, market, and execution risks along with any major evidence gaps in the uploaded documents.",
    icon: ShieldAlert,
  },
  {
    title: "Document Investigation",
    description: "Investigate claims in uploaded documents.",
    prompt:
      "Summarize the core factual claims made in the uploaded documents and highlight which statements are well supported versus lacking detail.",
    icon: FileSearch,
  },
];

function getEvidenceSummary(documents: StartupDocument[]): {
  label: string;
  toneClass: string;
  dotClass: string;
} {
  const completedCount = documents.filter(
    (doc) => doc.processing_status === "completed"
  ).length;
  const processingCount = documents.filter(
    (doc) =>
      doc.processing_status === "pending" ||
      doc.processing_status === "processing"
  ).length;

  if (documents.length === 0) {
    return {
      label: "No documents",
      toneClass: "border-[#C4CAD0] text-[#6C747B]",
      dotClass: "bg-[#8D969F]",
    };
  }

  if (completedCount > 0 && processingCount === 0) {
    return {
      label: "Ready",
      toneClass: "border-[#258568]/35 text-[#1F6B54]",
      dotClass: "bg-[#258568]",
    };
  }

  if (processingCount > 0) {
    return {
      label: completedCount > 0 ? "Updating" : "Processing",
      toneClass: "border-[#C28B3C]/40 text-[#8A6420]",
      dotClass: "bg-[#C28B3C]",
    };
  }

  return {
    label: "Attention needed",
    toneClass: "border-[#C65D5D]/35 text-[#A04444]",
    dotClass: "bg-[#C65D5D]",
  };
}

export function ResearchWelcomeExperience({
  startup,
  documents,
  conversationCount,
}: {
  startup: Startup;
  documents: StartupDocument[];
  conversationCount: number;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [question, setQuestion] = useState("");

  const completedDocs = documents.filter(
    (doc) => doc.processing_status === "completed"
  ).length;
  const evidence = getEvidenceSummary(documents);
  const metaParts = [startup.industry, startup.stage].filter(Boolean);

  async function handleCreate(
    _prev: FormState,
    formData: FormData
  ): Promise<FormState> {
    const raw = formData.get("question");
    const value = typeof raw === "string" ? raw.trim() : "";

    if (!value) {
      return { status: "error", message: "Enter a research question to start." };
    }

    if (value.length > MAX_QUESTION_LENGTH) {
      return {
        status: "error",
        message: "Questions must be 2,000 characters or fewer.",
      };
    }

    const clientRequestId = crypto.randomUUID();
    writeResearchWelcomeHandoff({
      version: HANDOFF_VERSION,
      startupId: startup.id,
      question: value,
      clientRequestId,
      createdAt: Date.now(),
    });

    const createData = new FormData();
    createData.set("startupId", startup.id);

    const result = await createConversationAction(initialFormState, createData);
    if (result && result.status === "error") {
      clearResearchWelcomeHandoff();
      return result;
    }

    return initialFormState;
  }

  const [state, formAction, pending] = useActionState(
    handleCreate,
    initialFormState
  );

  function applyPrompt(prompt: string) {
    setQuestion(prompt);
    const textarea = textareaRef.current;
    if (textarea) {
      textarea.focus();
      textarea.setSelectionRange(prompt.length, prompt.length);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-[920px] flex-col gap-5 pb-6 pt-1">
      {/* Compact real-data company context strip */}
      <section
        aria-label="Current research context"
        className="rounded-xl border border-[#E5E3DE] bg-white px-5 py-4 shadow-[0_1px_2px_rgba(16,17,19,0.04)]"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="type-overline text-[#6C747B]">
                CURRENT RESEARCH
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium ${evidence.toneClass}`}
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${evidence.dotClass}`}
                />
                {evidence.label}
              </span>
            </div>

            <h2 className="mt-1.5 truncate font-editorial text-[clamp(1.25rem,2vw,1.6rem)] leading-tight tracking-[-0.02em] text-[#111315]">
              {startup.name}
            </h2>

            <p className="mt-0.5 text-[12px] text-[#6C747B]">
              {metaParts.length > 0
                ? metaParts.join(" · ")
                : "Industry & stage not specified"}
            </p>
          </div>

          <dl className="grid shrink-0 grid-cols-3 gap-5 border-t border-[#E5E3DE] pt-3 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
            <div>
              <dt className="text-[10px] font-medium uppercase tracking-[0.06em] text-[#8D969F]">
                Documents
              </dt>
              <dd className="mt-0.5 font-mono text-[15px] font-semibold tabular-nums text-[#111315]">
                {completedDocs}
                {documents.length !== completedDocs && (
                  <span className="text-[11px] font-normal text-[#8D969F]">
                    /{documents.length}
                  </span>
                )}
              </dd>
            </div>

            <div>
              <dt className="text-[10px] font-medium uppercase tracking-[0.06em] text-[#8D969F]">
                Evidence
              </dt>
              <dd className="mt-0.5 text-[13px] font-medium text-[#24272C]">
                {evidence.label}
              </dd>
            </div>

            <div>
              <dt className="text-[10px] font-medium uppercase tracking-[0.06em] text-[#8D969F]">
                Threads
              </dt>
              <dd className="mt-0.5 font-mono text-[15px] font-semibold tabular-nums text-[#111315]">
                {conversationCount}
              </dd>
            </div>
          </dl>
        </div>

        {documents.length === 0 && (
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-[#C4CAD0] bg-[#FCFCFB] px-3.5 py-2.5">
            <p className="text-[12px] text-[#6C747B]">
              No documents have been uploaded yet. Evidence-backed answers
              require processed company documents.
            </p>
            <Link
              href={`/workspace/startups/${startup.id}/documents`}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-[#111315] px-3 text-[11.5px] font-medium text-[#F4F2ED] transition-colors hover:bg-[#24272C]"
            >
              <Upload size={12} />
              Upload documents
            </Link>
          </div>
        )}
      </section>

      {/* Main welcome prompt area */}
      <div className="flex flex-col items-center pt-1 text-center">
        <h3 className="font-editorial text-[clamp(1.35rem,2.3vw,1.8rem)] leading-snug tracking-[-0.02em] text-[#111315]">
          What would you like to investigate?
        </h3>
        <p className="mt-1.5 max-w-[560px] text-[13px] leading-relaxed text-[#6C747B]">
          Explore your selected company&apos;s business, financials, market
          position and potential risks using available evidence.
        </p>

        <div className="mt-5 grid w-full gap-3 text-left sm:grid-cols-2">
          {RESEARCH_PROMPTS.map(({ title, description, prompt, icon: Icon }) => (
            <button
              key={title}
              type="button"
              onClick={() => applyPrompt(prompt)}
              className="group flex items-start gap-3 rounded-xl border border-[#E5E3DE] bg-white px-4 py-3.5 transition-colors hover:border-[#C9A477]/70 hover:bg-[#FCFCFB] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9A477]"
            >
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E3DE] bg-[#F4F2ED]/70 text-[#24272C] transition-colors group-hover:border-[#C9A477]/50 group-hover:text-[#111315]">
                <Icon size={15} strokeWidth={1.7} />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-[#111315]">
                  {title}
                </span>
                <span className="mt-0.5 block text-[12px] leading-snug text-[#6C747B]">
                  {description}
                </span>
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Research composer directly visible above the fold */}
      <div className="w-full">
        <form
          ref={formRef}
          action={formAction}
          className="rounded-2xl border border-[#E5E3DE] bg-white p-2.5 shadow-[0_1px_2px_rgba(16,17,19,0.04),0_12px_32px_-18px_rgba(16,17,19,0.18)] transition-colors focus-within:border-[#C9A477] focus-within:ring-2 focus-within:ring-[#C9A477]/20"
        >
          <label htmlFor="research-welcome-input" className="sr-only">
            Research question
          </label>

          <textarea
            ref={textareaRef}
            id="research-welcome-input"
            name="question"
            rows={2}
            required
            maxLength={MAX_QUESTION_LENGTH}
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
                if (!pending && question.trim()) {
                  formRef.current?.requestSubmit();
                }
              }
            }}
            placeholder={`Ask an evidence-backed question about ${startup.name}…`}
            className="w-full resize-none border-0 bg-transparent px-2 py-1.5 text-[14px] leading-relaxed text-[#111315] placeholder:text-[#8D969F] focus:outline-none"
          />

          <div className="mt-1 flex items-center justify-between gap-3 px-1">
            <span className="font-mono text-[10px] tabular-nums text-[#8D969F]">
              {question.length}/{MAX_QUESTION_LENGTH}
            </span>

            <div className="flex items-center gap-3">
              <span className="hidden text-[11px] text-[#8D969F] sm:block">
                Enter to send · Shift+Enter for new line
              </span>

              <button
                type="submit"
                disabled={pending || !question.trim()}
                aria-label="Start research"
                className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-[#111315] px-3.5 text-[12px] font-medium text-[#F4F2ED] transition-colors hover:bg-[#24272C] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9A477] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {pending ? (
                  <LoaderCircle size={15} className="animate-spin" />
                ) : (
                  <Send size={15} />
                )}
                <span>Start research</span>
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
    </div>
  );
}
