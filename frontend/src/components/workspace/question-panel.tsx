"use client";

import { useActionState } from "react";
import { LoaderCircle, Quote, Search } from "lucide-react";

import { askQuestionAction } from "@/app/workspace/actions";
import { initialAnswerState } from "@/lib/action-state";

import { inputClassName, labelClassName, primaryButtonClassName } from "./ui";

type Citation = {
  citation_id: string;
  chunk_id: string;
  document_id: string;
  filename: string;
  page_number: number | null;
  source_location: string | null;
};

type Claim = {
  text: string;
  citation_ids: string[];
};

type Answer = {
  insufficient_evidence: boolean;
  claims: Claim[];
  citations: Citation[];
  abstention_reason: string | null;
};

function AnswerView({ question, answer }: { question: string; answer: Answer }) {
  const citationsById = new Map(
    answer.citations.map((citation) => [citation.citation_id, citation])
  );

  return (
    <div className="rounded-xl border border-[#E5E3DE] bg-[#FFFFFF] shadow-[0_1px_2px_rgba(16,17,19,0.04),0_10px_28px_-16px_rgba(16,17,19,0.16)]">
      <div className="flex items-start gap-3 border-b border-[#E5E3DE] px-5 py-4">
        <span className="mt-0.5 shrink-0 text-[#6C747B]">
          <Quote size={15} />
        </span>

        <p className="type-body-sm text-[#24272C]">{question}</p>
      </div>

      <div className="px-5 py-5">
        {answer.insufficient_evidence ? (
          <div className="rounded-lg border border-[#C28B3C]/40 bg-[#C28B3C]/[0.06] px-4 py-3">
            <p className="text-[12px] font-medium text-[#8A6420]">
              Insufficient evidence
            </p>

            <p className="mt-1 type-body-sm text-[#6C747B]">
              {answer.abstention_reason ??
                "The uploaded documents do not contain enough evidence to answer this question."}
            </p>
          </div>
        ) : (
          <ol className="flex flex-col gap-3">
            {answer.claims.map((claim, index) => (
              <li key={index} className="flex gap-3">
                <span className="mt-0.5 font-mono text-[11px] text-[#8D969F]">
                  {String(index + 1).padStart(2, "0")}
                </span>

                <div className="min-w-0">
                  <p className="type-body-sm text-[#24272C]">{claim.text}</p>

                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {claim.citation_ids.map((citationId) => {
                      const citation = citationsById.get(citationId);

                      return (
                        <span
                          key={citationId}
                          title={
                            citation?.filename ?? "Cited source"
                          }
                          className="inline-flex items-center rounded border border-[#C4CAD0] px-1.5 py-0.5 font-mono text-[10px] text-[#6C747B]"
                        >
                          {citationId}
                        </span>
                      );
                    })}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}

        {!answer.insufficient_evidence && answer.citations.length > 0 && (
          <div className="mt-6 border-t border-[#E5E3DE] pt-4">
            <p className="type-overline text-[#6C747B]">SOURCES</p>

            <ul className="mt-3 flex flex-col gap-2">
              {answer.citations.map((citation) => (
                <li
                  key={citation.citation_id}
                  className="flex items-baseline gap-2 type-caption text-[#24272C]"
                >
                  <span className="font-mono text-[10px] text-[#8D969F]">
                    {citation.citation_id}
                  </span>

                  <span className="min-w-0 truncate">{citation.filename}</span>

                  {citation.page_number !== null && (
                    <span className="shrink-0 text-[#6C747B]">
                      p. {citation.page_number}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

export function QuestionPanel({ startupId }: { startupId: string }) {
  const [state, formAction, pending] = useActionState(
    askQuestionAction,
    initialAnswerState
  );

  return (
    <div className="flex flex-col gap-6">
      <form
        action={formAction}
        className="flex flex-col gap-4 rounded-xl border border-[#E5E3DE] bg-[#FFFFFF] px-5 py-5 shadow-[0_1px_2px_rgba(16,17,19,0.04),0_10px_28px_-16px_rgba(16,17,19,0.16)]"
      >
        <input type="hidden" name="startupId" value={startupId} />

        <div>
          <label className={labelClassName} htmlFor="research-question">
            QUESTION
          </label>

          <textarea
            id="research-question"
            name="question"
            rows={3}
            required
            maxLength={2000}
            placeholder="Ask a question grounded in this startup's documents."
            className={inputClassName}
          />
        </div>

        {state.status === "error" && (
          <p role="alert" className="text-[12px] text-[#A04444]">
            {state.message}
          </p>
        )}

        <div>
          <button
            type="submit"
            disabled={pending}
            className={primaryButtonClassName}
          >
            {pending ? (
              <LoaderCircle size={15} className="animate-spin" />
            ) : (
              <Search size={15} />
            )}
            {pending ? "Researching…" : "Ask"}
          </button>
        </div>
      </form>

      {state.status === "answered" && (
        <AnswerView question={state.question} answer={state.answer} />
      )}
    </div>
  );
}
