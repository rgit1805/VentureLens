import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowUpRight,
  Building2,
  ExternalLink,
  FileText,
  MessageSquareText,
  Upload,
} from "lucide-react";

import { DeleteStartupButton } from "@/components/workspace/delete-startup-button";
import { EditStartupModalButton } from "@/components/workspace/startup-detail-actions";
import {
  EmptyState,
  PageShell,
  Panel,
  StatusPill,
  primaryButtonClassName,
  secondaryButtonClassName,
} from "@/components/workspace/ui";
import {
  BackendError,
  getStartup,
  listConversations,
  listDocuments,
  type Conversation,
  type Startup,
  type StartupDocument,
} from "@/lib/api";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = {
  title: "Startup Overview",
};

// Reads live company profile, documents, and research activity per request.
export const instant = false;

function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 1).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function getResearchStatus(
  completedDocs: number,
  processingDocs: number,
  conversationCount: number
): { label: string; badgeClass: string; dotClass: string } {
  if (conversationCount > 0) {
    return {
      label: "Research active",
      badgeClass: "border-[#258568]/35 text-[#1F6B54]",
      dotClass: "bg-[#258568]",
    };
  }
  if (completedDocs > 0) {
    return {
      label: "Evidence ready",
      badgeClass: "border-[#C9A477]/60 text-[#8A6420]",
      dotClass: "bg-[#C9A477]",
    };
  }
  if (processingDocs > 0) {
    return {
      label: "Processing evidence",
      badgeClass: "border-[#C28B3C]/40 text-[#8A6420]",
      dotClass: "bg-[#C28B3C]",
    };
  }
  return {
    label: "Awaiting evidence",
    badgeClass: "border-[#C4CAD0] text-[#6C747B]",
    dotClass: "bg-[#8D969F]",
  };
}

type ActivityEvent = {
  id: string;
  label: string;
  detail: string;
  timestamp: string;
  href?: string;
  kind: "document" | "research" | "company";
};

function buildRecentActivity(
  startup: Startup,
  documents: StartupDocument[],
  conversations: Conversation[]
): ActivityEvent[] {
  const events: ActivityEvent[] = [];

  for (const doc of documents) {
    events.push({
      id: `doc-${doc.id}`,
      label: "Document uploaded",
      detail: doc.filename,
      timestamp: doc.created_at,
      href: `/workspace/startups/${startup.id}/documents/${doc.id}`,
      kind: "document",
    });
  }

  for (const conv of conversations) {
    events.push({
      id: `conv-${conv.id}`,
      label:
        conv.message_count > 0
          ? "Research conversation active"
          : "Research conversation created",
      detail: conv.title,
      timestamp: conv.updated_at,
      href: `/workspace/startups/${startup.id}/research?conversation=${encodeURIComponent(conv.id)}`,
      kind: "research",
    });
  }

  if (
    new Date(startup.updated_at).getTime() -
      new Date(startup.created_at).getTime() >
    2000
  ) {
    events.push({
      id: `startup-updated-${startup.id}`,
      label: "Company details updated",
      detail: startup.name,
      timestamp: startup.updated_at,
      kind: "company",
    });
  }

  events.push({
    id: `startup-created-${startup.id}`,
    label: "Added to portfolio",
    detail: startup.name,
    timestamp: startup.created_at,
    kind: "company",
  });

  return events
    .sort(
      (a, b) =>
        new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    )
    .slice(0, 8);
}

const RESEARCH_AREAS = [
  {
    area: "Business",
    focus: "Business model, products and positioning",
  },
  {
    area: "Market",
    focus: "Market size, target customers and opportunity",
  },
  {
    area: "Financials",
    focus: "Revenue, margins, burn rate and financial health",
  },
  {
    area: "Competition",
    focus: "Competitive landscape and differentiation",
  },
  {
    area: "Risks",
    focus: "Operational, market and execution concerns",
  },
];

async function loadStartup(startupId: string): Promise<Startup> {
  try {
    return await getStartup(startupId);
  } catch (error) {
    if (
      error instanceof BackendError &&
      (error.status === 404 || error.status === 422)
    ) {
      notFound();
    }

    throw error;
  }
}

export default async function StartupOverviewPage({
  params,
}: {
  params: Promise<{ startupId: string }>;
}) {
  const { startupId } = await params;
  const startup = await loadStartup(startupId);

  const [docsResult, convsResult] = await Promise.allSettled([
    listDocuments(startup.id),
    listConversations(startup.id, { limit: 10, offset: 0 }),
  ]);

  const documents = docsResult.status === "fulfilled" ? docsResult.value : [];
  const conversations =
    convsResult.status === "fulfilled" ? convsResult.value.items : [];
  const totalConversations =
    convsResult.status === "fulfilled" ? convsResult.value.total : 0;

  const completedDocs = documents.filter(
    (doc) => doc.processing_status === "completed"
  ).length;
  const processingDocs = documents.filter(
    (doc) =>
      doc.processing_status === "pending" ||
      doc.processing_status === "processing"
  ).length;

  const statusMeta = getResearchStatus(
    completedDocs,
    processingDocs,
    totalConversations
  );

  const activity = buildRecentActivity(startup, documents, conversations);
  const lastActivityDate = activity[0]?.timestamp ?? startup.updated_at;
  const metaLine = [startup.industry, startup.stage]
    .filter(Boolean)
    .join(" · ");

  const navItems = [
    {
      label: "Overview",
      href: `/workspace/startups/${startup.id}`,
      active: true,
    },
    {
      label: "Documents",
      href: `/workspace/startups/${startup.id}/documents`,
      count: documents.length,
      active: false,
    },
    {
      label: "Research Assistant",
      href: `/workspace/startups/${startup.id}/research`,
      count: totalConversations,
      active: false,
    },
  ];

  return (
    <PageShell
      maxWidth="max-w-[1360px]"
      gap="gap-5"
      padding="px-4 py-4 sm:px-6 sm:py-5 lg:px-8"
    >
      {/* Compact Institutional Company Header */}
      <header className="flex flex-col gap-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 items-start gap-3.5">
            <span
              aria-hidden="true"
              className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E5E3DE] bg-white font-mono text-[13px] font-semibold text-[#111315] shadow-[0_1px_2px_rgba(16,17,19,0.04)]"
            >
              {getInitials(startup.name)}
            </span>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#8D969F]">
                <Link
                  href="/workspace/startups"
                  className="transition-colors hover:text-[#111315]"
                >
                  Startup Portfolio
                </Link>
                <span aria-hidden="true">/</span>
                <span className="text-[#6C747B]">Company</span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusMeta.badgeClass}`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
                  />
                  {statusMeta.label}
                </span>
              </div>

              <h1 className="mt-1 truncate font-editorial text-[clamp(1.5rem,2.5vw,2.1rem)] leading-tight tracking-[-0.03em] text-[#111315]">
                {startup.name}
              </h1>

              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#6C747B]">
                <span>{metaLine || "Sector & stage not recorded"}</span>

                {startup.website && (
                  <>
                    <span aria-hidden="true" className="text-[#C4CAD0]">
                      ·
                    </span>
                    <a
                      href={startup.website}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 underline decoration-[#C4CAD0] underline-offset-2 transition-colors hover:text-[#111315] hover:decoration-[#111315]"
                    >
                      {startup.website.replace(/^https?:\/\//, "")}
                      <ExternalLink size={11} />
                    </a>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <EditStartupModalButton startup={startup} />

            <Link
              href={`/workspace/startups/${startup.id}/research`}
              className={primaryButtonClassName}
            >
              <MessageSquareText size={14} />
              Open Research
            </Link>

            <DeleteStartupButton
              startupId={startup.id}
              startupName={startup.name}
            />
          </div>
        </div>

        {/* Compact metadata strip */}
        <dl className="flex flex-wrap items-center gap-x-7 gap-y-2 border-t border-[#E5E3DE] pt-3 text-[12px]">
          <div className="flex items-center gap-2">
            <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8D969F]">
              Added
            </dt>
            <dd className="tabular-nums text-[#24272C]">
              {formatDate(startup.created_at)}
            </dd>
          </div>

          <div className="flex items-center gap-2">
            <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8D969F]">
              Documents
            </dt>
            <dd className="font-mono tabular-nums text-[#111315]">
              {completedDocs}
              {documents.length !== completedDocs && (
                <span className="text-[#8D969F]">/{documents.length}</span>
              )}
            </dd>
          </div>

          <div className="flex items-center gap-2">
            <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8D969F]">
              Threads
            </dt>
            <dd className="font-mono tabular-nums text-[#111315]">
              {totalConversations}
            </dd>
          </div>

          <div className="flex items-center gap-2">
            <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8D969F]">
              Last activity
            </dt>
            <dd className="tabular-nums text-[#24272C]">
              {formatDate(lastActivityDate)}
            </dd>
          </div>
        </dl>

        {/* Horizontal company navigation (real functional routes only) */}
        <nav
          aria-label="Company workspace navigation"
          className="flex items-center gap-1 overflow-x-auto border-b border-[#E5E3DE]"
        >
          {navItems.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              aria-current={item.active ? "page" : undefined}
              className={`relative inline-flex shrink-0 items-center gap-2 px-3.5 py-2.5 text-[12.5px] font-medium transition-colors ${
                item.active
                  ? "text-[#111315]"
                  : "text-[#6C747B] hover:text-[#111315]"
              }`}
            >
              <span>{item.label}</span>
              {item.count !== undefined && (
                <span className="rounded-full bg-[#F4F2ED] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[#6C747B]">
                  {item.count}
                </span>
              )}
              {item.active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-[2px] bg-[#C9A477]"
                />
              )}
            </Link>
          ))}
        </nav>
      </header>

      {/* Main Overview Layout */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] lg:items-start">
        <div className="flex min-w-0 flex-col gap-5">
          {/* A. Company Overview */}
          <Panel className="px-5 py-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="type-overline text-[#6C747B]">COMPANY OVERVIEW</h2>
              <span className="text-[11px] text-[#8D969F]">
                Updated {formatDate(startup.updated_at)}
              </span>
            </div>

            {startup.description ? (
              <p className="mt-3 max-w-[70ch] whitespace-pre-wrap text-[14px] leading-[1.7] text-[#24272C]">
                {startup.description}
              </p>
            ) : (
              <p className="mt-3 text-[13px] italic text-[#8D969F]">
                No company description recorded yet. Use Edit above to add a
                summary of the business model, products, and target customers.
              </p>
            )}

            <dl className="mt-5 grid gap-4 border-t border-[#E5E3DE] pt-4 sm:grid-cols-3">
              <div>
                <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8D969F]">
                  Industry
                </dt>
                <dd className="mt-1 text-[13px] text-[#111315]">
                  {startup.industry || "Not recorded"}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8D969F]">
                  Funding Stage
                </dt>
                <dd className="mt-1 text-[13px] text-[#111315]">
                  {startup.stage || "Not recorded"}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8D969F]">
                  Website
                </dt>
                <dd className="mt-1 truncate text-[13px] text-[#111315]">
                  {startup.website ? (
                    <a
                      href={startup.website}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="underline decoration-[#C4CAD0] underline-offset-2 hover:decoration-[#111315]"
                    >
                      {startup.website.replace(/^https?:\/\//, "")}
                    </a>
                  ) : (
                    "Not recorded"
                  )}
                </dd>
              </div>
            </dl>
          </Panel>

          {/* B. Investment Research Summary */}
          <Panel className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E3DE] px-5 py-4">
              <div>
                <h2 className="text-[13px] font-semibold text-[#111315]">
                  Investment Research Summary
                </h2>
                <p className="mt-0.5 text-[12px] text-[#6C747B]">
                  Evidence readiness across core diligence areas.
                </p>
              </div>

              <Link
                href={`/workspace/startups/${startup.id}/research`}
                className={secondaryButtonClassName}
              >
                Investigate
                <ArrowUpRight size={13} />
              </Link>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#E5E3DE] bg-[#FCFCFB] text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8D969F]">
                    <th className="px-5 py-2.5">Research Area</th>
                    <th className="px-4 py-2.5">Focus</th>
                    <th className="px-5 py-2.5 text-right">Evidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E3DE]">
                  {RESEARCH_AREAS.map(({ area, focus }) => (
                    <tr key={area} className="hover:bg-[#F4F2ED]/50">
                      <td className="px-5 py-3 text-[13px] font-medium text-[#111315]">
                        {area}
                      </td>
                      <td className="px-4 py-3 text-[12px] text-[#6C747B]">
                        {focus}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${
                            completedDocs > 0
                              ? "border-[#C9A477]/60 text-[#8A6420]"
                              : "border-[#C4CAD0] text-[#6C747B]"
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`h-1.5 w-1.5 rounded-full ${
                              completedDocs > 0
                                ? "bg-[#C9A477]"
                                : "bg-[#8D969F]"
                            }`}
                          />
                          {completedDocs > 0 ? "Docs available" : "No docs"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          {/* C. Documents & Evidence */}
          <Panel className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E3DE] px-5 py-4">
              <div>
                <h2 className="text-[13px] font-semibold text-[#111315]">
                  Documents &amp; Evidence
                </h2>
                <p className="mt-0.5 text-[12px] text-[#6C747B]">
                  {documents.length === 1
                    ? "1 uploaded document."
                    : `${documents.length} uploaded documents.`}
                </p>
              </div>

              <Link
                href={`/workspace/startups/${startup.id}/documents`}
                className={secondaryButtonClassName}
              >
                <Upload size={13} />
                Manage documents
              </Link>
            </div>

            {documents.length === 0 ? (
              <div className="px-5 py-8">
                <EmptyState
                  title="No documents uploaded"
                  description="Upload pitch decks, financial reports, or memos to enable evidence-backed research."
                >
                  <Link
                    href={`/workspace/startups/${startup.id}/documents`}
                    className={primaryButtonClassName}
                  >
                    <Upload size={14} />
                    Upload documents
                  </Link>
                </EmptyState>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[#E5E3DE] bg-[#FCFCFB] text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8D969F]">
                      <th className="px-5 py-2.5">Document</th>
                      <th className="px-4 py-2.5">Type</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Uploaded</th>
                      <th className="px-5 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E3DE]">
                    {documents.slice(0, 6).map((doc) => (
                      <tr key={doc.id} className="hover:bg-[#F4F2ED]/50">
                        <td className="px-5 py-3">
                          <Link
                            href={`/workspace/startups/${startup.id}/documents/${doc.id}`}
                            className="inline-flex max-w-[280px] items-center gap-2 text-[12.5px] font-medium text-[#111315] hover:underline"
                          >
                            <FileText
                              size={13}
                              className="shrink-0 text-[#8D969F]"
                            />
                            <span className="truncate">{doc.filename}</span>
                          </Link>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] uppercase text-[#6C747B]">
                          {doc.file_type.replace(/^\./, "")}
                        </td>
                        <td className="px-4 py-3">
                          <StatusPill status={doc.processing_status} />
                        </td>
                        <td className="px-4 py-3 text-[12px] tabular-nums text-[#6C747B]">
                          {formatDate(doc.created_at)}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <Link
                            href={`/workspace/startups/${startup.id}/documents/${doc.id}`}
                            className="inline-flex items-center gap-1 text-[12px] font-medium text-[#24272C] hover:text-[#111315]"
                          >
                            View
                            <ArrowUpRight size={12} />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>

        {/* D. Recent Research Activity */}
        <Panel className="overflow-hidden">
          <div className="border-b border-[#E5E3DE] px-5 py-4">
            <h2 className="text-[13px] font-semibold text-[#111315]">
              Recent Activity
            </h2>
            <p className="mt-0.5 text-[12px] text-[#6C747B]">
              Latest company, document, and research updates.
            </p>
          </div>

          <ol className="divide-y divide-[#E5E3DE]">
            {activity.map((event) => {
              const Icon =
                event.kind === "document"
                  ? FileText
                  : event.kind === "research"
                    ? MessageSquareText
                    : Building2;

              const inner = (
                <div className="flex items-start gap-3 px-5 py-3.5">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#E5E3DE] bg-[#FCFCFB] text-[#6C747B]">
                    <Icon size={13} />
                  </span>

                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] font-medium text-[#111315]">
                      {event.label}
                    </p>
                    <p className="mt-0.5 truncate text-[12px] text-[#6C747B]">
                      {event.detail}
                    </p>
                    <p className="mt-1 text-[11px] tabular-nums text-[#8D969F]">
                      {formatDate(event.timestamp)}
                    </p>
                  </div>
                </div>
              );

              return (
                <li key={event.id}>
                  {event.href ? (
                    <Link
                      href={event.href}
                      className="block transition-colors hover:bg-[#F4F2ED]/60"
                    >
                      {inner}
                    </Link>
                  ) : (
                    inner
                  )}
                </li>
              );
            })}
          </ol>
        </Panel>
      </div>
    </PageShell>
  );
}
