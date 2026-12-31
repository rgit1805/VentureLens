import Link from "next/link";
import { Quote } from "lucide-react";

import type { MessageAnswerPayload, MessageCitation } from "@/lib/api";

type AnswerViewProps = {
  question?: string;
  answer: MessageAnswerPayload;
  startupId: string;
  showContainer?: boolean;
  onSelectCitation?: (citationId: string) => void;
};

function CitationRow({
  citation,
  startupId,
}: {
  citation: MessageCitation;
  startupId: string;
}) {
  const label = (
    <>
      <span className="font-mono text-[10px] text-[#8D969F]">
        {citation.citation_id}
      </span>

      <span className="min-w-0 truncate">{citation.filename}</span>

      {citation.page_number !== null && (
        <span className="shrink-0 text-[#6C747B]">
          p. {citation.page_number}
        </span>
      )}

      {!citation.source_available && (
        <span className="shrink-0 rounded-full border border-[#C4CAD0] px-2 py-0.5 text-[10px] font-medium text-[#6C747B]">
          Source unavailable
        </span>
      )}
    </>
  );

  if (citation.source_available) {
    return (
      <li>
        <Link
          href={`/workspace/startups/${startupId}/documents/${citation.document_id}`}
          className="flex items-baseline gap-2 type-caption text-[#24272C] underline decoration-[#C4CAD0] underline-offset-2 transition-colors hover:decoration-[#101113]"
        >
          {label}
        </Link>
      </li>
    );
  }

  return (
    <li className="flex items-baseline gap-2 type-caption text-[#6C747B]">
      {label}
    </li>
  );
}

export function AnswerView({
  question,
  answer,
  startupId,
  showContainer = false,
  onSelectCitation,
}: AnswerViewProps) {
  const citationsById = new Map(
    answer.citations.map((citation) => [citation.citation_id, citation])
  );

  const body = (
    <div>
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
              <span className="mt-0.5 font-mono text-[11px] tabular-nums text-[#8D969F]">
                {String(index + 1).padStart(2, "0")}
              </span>

              <div className="min-w-0">
                <p className="type-body-sm leading-relaxed text-[#24272C]">
                  {claim.text}
                </p>

                <div className="mt-2 flex flex-wrap gap-1.5">
                  {claim.citation_ids.map((citationId) => {
                    const citation = citationsById.get(citationId);
                    const available = citation?.source_available ?? false;

                    if (onSelectCitation && citation) {
                      return (
                        <button
                          key={citationId}
                          type="button"
                          onClick={() => onSelectCitation(citationId)}
                          title={`${citation.filename}${available ? "" : " (source unavailable)"} — inspect in evidence panel`}
                          className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#C9A477] ${
                            available
                              ? "border-[#C4CAD0] bg-white text-[#111315] hover:border-[#C9A477] hover:bg-[#C9A477]/10"
                              : "border-[#E5E3DE] bg-[#FCFCFB] text-[#8D969F] hover:border-[#C4CAD0]"
                          }`}
                        >
                          {citationId}
                        </button>
                      );
                    }

                    if (citation && available) {
                      return (
                        <Link
                          key={citationId}
                          href={`/workspace/startups/${startupId}/documents/${citation.document_id}`}
                          title={citation.filename}
                          className="inline-flex items-center rounded border border-[#C4CAD0] bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#24272C] transition-colors hover:border-[#101113]"
                        >
                          {citationId}
                        </Link>
                      );
                    }

                    return (
                      <span
                        key={citationId}
                        title={
                          citation
                            ? `${citation.filename} (source unavailable)`
                            : "Cited source"
                        }
                        className="inline-flex items-center rounded border border-[#E5E3DE] px-1.5 py-0.5 font-mono text-[10px] text-[#8D969F]"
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
        <div className="mt-5 border-t border-[#E5E3DE] pt-4">
          <p className="type-overline text-[#6C747B]">SOURCES</p>

          <ul className="mt-3 flex flex-col gap-2">
            {answer.citations.map((citation) => (
              <CitationRow
                key={citation.citation_id}
                citation={citation}
                startupId={startupId}
              />
            ))}
          </ul>
        </div>
      )}
    </div>
  );

  if (!showContainer) {
    return body;
  }

  return (
    <div className="rounded-xl border border-[#E5E3DE] bg-white shadow-[0_1px_2px_rgba(16,17,19,0.04),0_10px_28px_-16px_rgba(16,17,19,0.16)]">
      {question && (
        <div className="flex items-start gap-3 border-b border-[#E5E3DE] px-5 py-4">
          <span className="mt-0.5 shrink-0 text-[#6C747B]">
            <Quote size={15} />
          </span>

          <p className="type-body-sm text-[#24272C]">{question}</p>
        </div>
      )}

      <div className="px-5 py-5">{body}</div>
    </div>
  );
}
