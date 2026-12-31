"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ExternalLink,
  FileText,
  PanelRightClose,
  Upload,
} from "lucide-react";

import type {
  ConversationMessage,
  MessageCitation,
  StartupDocument,
} from "@/lib/api";

import { StatusPill } from "./ui";

export type EvidenceCitationEntry = {
  citation: MessageCitation;
  messageSequence: number;
  supportingClaims: string[];
};

function collectEvidenceEntries(
  messages: ConversationMessage[]
): EvidenceCitationEntry[] {
  const byKey = new Map<string, EvidenceCitationEntry>();

  for (const message of messages) {
    if (message.role !== "assistant" || !message.answer_payload) {
      continue;
    }

    const payload = message.answer_payload;
    const claimsByCitation = new Map<string, string[]>();
    for (const claim of payload.claims) {
      for (const cid of claim.citation_ids) {
        const list = claimsByCitation.get(cid) ?? [];
        list.push(claim.text);
        claimsByCitation.set(cid, list);
      }
    }

    for (const citation of payload.citations) {
      const key = `${message.sequence_number}:${citation.citation_id}`;
      byKey.set(key, {
        citation,
        messageSequence: message.sequence_number,
        supportingClaims: claimsByCitation.get(citation.citation_id) ?? [],
      });
    }
  }

  return Array.from(byKey.values()).reverse();
}

export function ResearchEvidencePanel({
  startupId,
  documents,
  messages,
  highlightedCitationKey,
  onClose,
}: {
  startupId: string;
  documents: StartupDocument[];
  messages: ConversationMessage[];
  highlightedCitationKey?: string | null;
  onClose: () => void;
}) {
  const evidenceEntries = collectEvidenceEntries(messages);
  const completedDocs = documents.filter(
    (doc) => doc.processing_status === "completed"
  );
  const processingDocs = documents.filter(
    (doc) =>
      doc.processing_status === "pending" ||
      doc.processing_status === "processing"
  );

  const latestAssistant = [...messages]
    .reverse()
    .find((msg) => msg.role === "assistant" && msg.answer_payload);
  const latestAbstention = latestAssistant?.answer_payload?.insufficient_evidence
    ? latestAssistant.answer_payload.abstention_reason
    : null;

  return (
    <aside
      aria-label="Evidence panel"
      className="flex h-full min-h-0 flex-col border-t border-[#E5E3DE] bg-[#FCFCFB] lg:w-[320px] lg:shrink-0 lg:border-l lg:border-t-0 xl:w-[356px]"
    >
      <div className="flex shrink-0 items-center justify-between border-b border-[#E5E3DE] px-4 py-3.5">
        <div className="min-w-0">
          <p className="type-overline text-[#6C747B]">EVIDENCE PANEL</p>
          <p className="mt-0.5 text-[11px] text-[#8D969F]">
            <span className="tabular-nums">{evidenceEntries.length}</span>{" "}
            {evidenceEntries.length === 1 ? "citation" : "citations"} ·{" "}
            <span className="tabular-nums">{completedDocs.length}</span>{" "}
            {completedDocs.length === 1 ? "ready doc" : "ready docs"}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Collapse evidence panel"
          title="Collapse evidence panel"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E3DE] bg-white text-[#24272C] transition-colors hover:bg-[#F4F2ED] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9A477]"
        >
          <PanelRightClose size={15} />
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
        {latestAbstention !== null && (
          <div
            role="status"
            className="rounded-lg border border-[#C9A477]/50 bg-[#C9A477]/[0.08] px-3.5 py-3"
          >
            <div className="flex items-center gap-2 text-[#8A6420]">
              <AlertTriangle size={14} className="shrink-0" />
              <p className="text-[12px] font-medium">Insufficient evidence</p>
            </div>
            <p className="mt-1.5 text-[12px] leading-relaxed text-[#6C747B]">
              {latestAbstention ||
                "The processed documents do not contain enough evidence to support a conclusive answer."}
            </p>
          </div>
        )}

        <section aria-label="Citations from this conversation">
          <div className="flex items-center justify-between">
            <h3 className="type-overline text-[#6C747B]">CITATIONS</h3>
          </div>

          {evidenceEntries.length === 0 ? (
            <p className="mt-2.5 rounded-lg border border-dashed border-[#C4CAD0] bg-white px-3.5 py-4 text-[12px] leading-relaxed text-[#6C747B]">
              No source citations yet. Citations from evidence-backed responses
              will appear here with document and page references.
            </p>
          ) : (
            <ul className="mt-2.5 space-y-2.5">
              {evidenceEntries.map((entry) => {
                const { citation, messageSequence, supportingClaims } = entry;
                const entryKey = `${messageSequence}:${citation.citation_id}`;
                const highlighted = highlightedCitationKey === entryKey;

                return (
                  <li
                    key={entryKey}
                    className={`rounded-lg border px-3.5 py-3 transition-colors ${
                      highlighted
                        ? "border-[#C9A477] bg-[#C9A477]/[0.08]"
                        : "border-[#E5E3DE] bg-white"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="inline-flex shrink-0 items-center rounded border border-[#C4CAD0] bg-[#FCFCFB] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#111315]">
                          {citation.citation_id}
                        </span>
                        <span className="font-mono text-[10px] text-[#8D969F]">
                          #{messageSequence}
                        </span>
                      </div>

                      {citation.source_available ? (
                        <span className="shrink-0 rounded-full border border-[#258568]/35 px-2 py-0.5 text-[10px] font-medium text-[#1F6B54]">
                          Verified source
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-full border border-[#C4CAD0] px-2 py-0.5 text-[10px] font-medium text-[#6C747B]">
                          Unavailable
                        </span>
                      )}
                    </div>

                    <div className="mt-2 flex items-start gap-2">
                      <FileText
                        size={13}
                        className="mt-0.5 shrink-0 text-[#8D969F]"
                      />
                      <div className="min-w-0 flex-1">
                        {citation.source_available ? (
                          <Link
                            href={`/workspace/startups/${startupId}/documents/${citation.document_id}`}
                            className="inline-flex max-w-full items-center gap-1 text-[12px] font-medium text-[#111315] underline decoration-[#C4CAD0] underline-offset-2 transition-colors hover:decoration-[#111315]"
                          >
                            <span className="truncate">{citation.filename}</span>
                            <ExternalLink size={11} className="shrink-0" />
                          </Link>
                        ) : (
                          <p className="truncate text-[12px] font-medium text-[#6C747B]">
                            {citation.filename}
                          </p>
                        )}

                        {(citation.page_number !== null ||
                          citation.source_location) && (
                          <p className="mt-0.5 text-[11px] text-[#8D969F]">
                            {citation.page_number !== null
                              ? `Page ${citation.page_number}`
                              : null}
                            {citation.page_number !== null &&
                            citation.source_location
                              ? " · "
                              : null}
                            {citation.source_location ?? null}
                          </p>
                        )}
                      </div>
                    </div>

                    {supportingClaims.length > 0 && (
                      <div className="mt-2.5 border-t border-[#E5E3DE] pt-2">
                        <p className="text-[10px] font-medium uppercase tracking-[0.06em] text-[#8D969F]">
                          Referenced claim
                        </p>
                        <p className="mt-1 line-clamp-4 text-[11.5px] leading-relaxed text-[#42474D]">
                          {supportingClaims[0]}
                        </p>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section
          aria-label="Company documents"
          className="border-t border-[#E5E3DE] pt-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="type-overline text-[#6C747B]">DATA ROOM</h3>
            <Link
              href={`/workspace/startups/${startupId}/documents`}
              className="text-[11px] font-medium text-[#24272C] underline decoration-[#C4CAD0] underline-offset-2 transition-colors hover:decoration-[#111315]"
            >
              Manage
            </Link>
          </div>

          {documents.length === 0 ? (
            <div className="mt-2.5 rounded-lg border border-dashed border-[#C4CAD0] bg-white px-3.5 py-4">
              <p className="text-[12px] font-medium text-[#24272C]">
                No documents uploaded
              </p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-[#6C747B]">
                Upload company documents to enable evidence-backed research.
              </p>
              <Link
                href={`/workspace/startups/${startupId}/documents`}
                className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#111315] px-3 text-[11px] font-medium text-[#F4F2ED] transition-colors hover:bg-[#24272C]"
              >
                <Upload size={12} />
                Upload documents
              </Link>
            </div>
          ) : (
            <>
              {processingDocs.length > 0 && (
                <p
                  role="status"
                  className="mt-2 rounded-lg border border-[#C28B3C]/40 bg-[#C28B3C]/[0.06] px-3 py-2 text-[11px] text-[#8A6420]"
                >
                  {processingDocs.length}{" "}
                  {processingDocs.length === 1 ? "document is" : "documents are"}{" "}
                  still processing and will become searchable automatically.
                </p>
              )}

              <ul className="mt-2.5 space-y-1.5">
                {documents.map((doc) => (
                  <li key={doc.id}>
                    <Link
                      href={`/workspace/startups/${startupId}/documents/${doc.id}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#E5E3DE] bg-white px-3 py-2 transition-colors hover:bg-[#F4F2ED]/70"
                    >
                      <span className="min-w-0 truncate text-[12px] text-[#24272C]">
                        {doc.filename}
                      </span>
                      <StatusPill status={doc.processing_status} />
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </aside>
  );
}
