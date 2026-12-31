import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  FileText,
  MessageSquare,
  MessageSquareText,
  Plus,
  Upload,
} from "lucide-react";

import {
  PageShell,
  Panel,
  primaryButtonClassName,
  secondaryButtonClassName,
} from "@/components/workspace/ui";
import {
  listConversations,
  listDocuments,
  listStartups,
  type Conversation,
  type Startup,
  type StartupDocument,
} from "@/lib/api";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = {
  title: "Overview",
};

// Composes live authenticated reads across the workspace per request.
export const instant = false;

type StartupSnapshot = {
  startup: Startup;
  documents: StartupDocument[];
  conversations: Conversation[];
  totalConversations: number;
  lastActivityAt: string;
};

type ActivityItem = {
  id: string;
  title: string;
  context: string;
  timestamp: string;
  href: string;
  kind: "document" | "research" | "company";
};

type AttentionItem = {
  id: string;
  title: string;
  context: string;
  actionLabel: string;
  href: string;
  severity: "critical" | "warning";
};

function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 1).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

async function loadSnapshot(startup: Startup): Promise<StartupSnapshot> {
  const [docsResult, convsResult] = await Promise.allSettled([
    listDocuments(startup.id),
    listConversations(startup.id, { limit: 5, offset: 0 }),
  ]);

  const documents = docsResult.status === "fulfilled" ? docsResult.value : [];
  const conversations =
    convsResult.status === "fulfilled" ? convsResult.value.items : [];
  const totalConversations =
    convsResult.status === "fulfilled" ? convsResult.value.total : 0;

  const timestamps = [
    startup.updated_at,
    ...documents.map((doc) => doc.updated_at),
    ...conversations.map((conv) => conv.updated_at),
  ];
  const latest = timestamps.reduce((best, curr) =>
    new Date(curr).getTime() > new Date(best).getTime() ? curr : best
  );

  return {
    startup,
    documents,
    conversations,
    totalConversations,
    lastActivityAt: latest,
  };
}

function buildRecentActivity(snapshots: StartupSnapshot[]): ActivityItem[] {
  const items: ActivityItem[] = [];

  for (const snap of snapshots) {
    const { startup, documents, conversations } = snap;

    for (const doc of documents) {
      items.push({
        id: `doc-${doc.id}`,
        title:
          doc.processing_status === "completed"
            ? "Document processed"
            : doc.processing_status === "failed"
              ? "Document processing failed"
              : "Document uploaded",
        context: `${startup.name} · ${doc.filename}`,
        timestamp:
          doc.processing_status === "completed"
            ? doc.updated_at
            : doc.created_at,
        href: `/workspace/startups/${startup.id}/documents/${doc.id}`,
        kind: "document",
      });
    }

    for (const conv of conversations) {
      items.push({
        id: `conv-${conv.id}`,
        title:
          conv.message_count > 0
            ? "Research conversation updated"
            : "Research conversation created",
        context: `${startup.name} · ${conv.title}`,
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
      items.push({
        id: `startup-upd-${startup.id}`,
        title: "Company details updated",
        context: startup.name,
        timestamp: startup.updated_at,
        href: `/workspace/startups/${startup.id}`,
        kind: "company",
      });
    } else {
      items.push({
        id: `startup-new-${startup.id}`,
        title: "Startup added to portfolio",
        context: startup.name,
        timestamp: startup.created_at,
        href: `/workspace/startups/${startup.id}`,
        kind: "company",
      });
    }
  }

  return items
    .sort(
      (a, b) =>
        new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    )
    .slice(0, 8);
}

function buildAttentionItems(snapshots: StartupSnapshot[]): AttentionItem[] {
  const items: AttentionItem[] = [];

  for (const snap of snapshots) {
    const { startup, documents, conversations } = snap;

    for (const doc of documents) {
      if (doc.processing_status === "failed") {
        items.push({
          id: `fail-doc-${doc.id}`,
          title: "Document processing failed",
          context: `${startup.name} · ${doc.filename}`,
          actionLabel: "Review",
          href: `/workspace/startups/${startup.id}/documents/${doc.id}`,
          severity: "critical",
        });
      }
    }

    for (const conv of conversations) {
      if (conv.has_expired_turn && !conv.has_active_turn) {
        items.push({
          id: `exp-conv-${conv.id}`,
          title: "Research turn timed out",
          context: `${startup.name} · ${conv.title}`,
          actionLabel: "Open",
          href: `/workspace/startups/${startup.id}/research?conversation=${encodeURIComponent(conv.id)}`,
          severity: "warning",
        });
      }
    }

    const completedCount = documents.filter(
      (doc) => doc.processing_status === "completed"
    ).length;
    const processingCount = documents.filter(
      (doc) =>
        doc.processing_status === "pending" ||
        doc.processing_status === "processing"
    ).length;

    if (documents.length === 0) {
      items.push({
        id: `no-docs-${startup.id}`,
        title: "No documents uploaded",
        context: `${startup.name} · Evidence required for research`,
        actionLabel: "Upload",
        href: `/workspace/startups/${startup.id}/documents`,
        severity: "warning",
      });
    } else if (completedCount === 0 && processingCount === 0) {
      items.push({
        id: `no-ready-${startup.id}`,
        title: "No usable evidence",
        context: `${startup.name} · All documents failed or incomplete`,
        actionLabel: "Inspect",
        href: `/workspace/startups/${startup.id}/documents`,
        severity: "critical",
      });
    }
  }

  return items
    .sort((a, b) =>
      a.severity === b.severity ? 0 : a.severity === "critical" ? -1 : 1
    )
    .slice(0, 6);
}

export default async function WorkspacePage() {
  const startups = await listStartups();
  const snapshots = await Promise.all(startups.map(loadSnapshot));

  const allDocuments = snapshots.flatMap((snap) => snap.documents);
  const completedDocs = allDocuments.filter(
    (doc) => doc.processing_status === "completed"
  ).length;
  const processingDocs = allDocuments.filter(
    (doc) =>
      doc.processing_status === "pending" ||
      doc.processing_status === "processing"
  ).length;
  const totalConversations = snapshots.reduce(
    (sum, snap) => sum + snap.totalConversations,
    0
  );

  const recentActivity = buildRecentActivity(snapshots);
  const attentionItems = buildAttentionItems(snapshots);

  const continueResearch = [...snapshots]
    .sort(
      (a, b) =>
        new Date(b.lastActivityAt).getTime() -
        new Date(a.lastActivityAt).getTime()
    )
    .slice(0, 4);

  const lastUpdated = recentActivity[0]?.timestamp;

  return (
    <PageShell
      maxWidth="max-w-[1360px]"
      gap="gap-5"
      padding="px-4 py-4 sm:px-6 sm:py-5 lg:px-8"
    >
      {/* Minimal command-center header with quick actions */}
      <header className="flex flex-col gap-3 border-b border-[#E5E3DE] pb-3.5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="font-editorial text-[clamp(1.4rem,2.2vw,1.85rem)] leading-tight tracking-[-0.03em] text-[#111315]">
            Overview
          </h1>
          {lastUpdated && (
            <p className="mt-1 text-[11.5px] text-[#8D969F]">
              Last activity {formatDate(lastUpdated)}
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Link href="/workspace/assistant" className={secondaryButtonClassName}>
            <MessageSquare size={14} />
            Ask Anything
          </Link>

          <Link href="/workspace/startups" className={primaryButtonClassName}>
            <Plus size={14} />
            Add Startup
          </Link>
        </div>
      </header>

      {/* A. Workspace research activity metrics (real backend data only) */}
      <section
        aria-label="Research activity metrics"
        className="grid grid-cols-2 divide-x divide-y divide-[#E5E3DE] overflow-hidden rounded-xl border border-[#E5E3DE] bg-white shadow-[0_1px_2px_rgba(16,17,19,0.04)] sm:grid-cols-4 sm:divide-y-0"
      >
        {[
          {
            label: "Active Research",
            value: totalConversations,
            hint: "Research threads",
            critical: false,
          },
          {
            label: "Documents Processed",
            value: completedDocs,
            hint: "Ready for research",
            critical: false,
          },
          {
            label: "In Processing",
            value: processingDocs,
            hint: "Queued or ingesting",
            critical: false,
          },
          {
            label: "Needs Attention",
            value: attentionItems.length,
            hint: "Actionable items",
            critical: attentionItems.some((item) => item.severity === "critical"),
          },
        ].map((metric) => (
          <div key={metric.label} className="px-5 py-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8D969F]">
              {metric.label}
            </p>
            <p
              className={`mt-1.5 font-mono text-[24px] font-semibold leading-none tabular-nums ${
                metric.critical && metric.value > 0
                  ? "text-[#A04444]"
                  : "text-[#111315]"
              }`}
            >
              {String(metric.value).padStart(2, "0")}
            </p>
            <p className="mt-1.5 text-[11px] text-[#8D969F]">{metric.hint}</p>
          </div>
        ))}
      </section>

      {/* B & D. Balanced two-column activity + attention core */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:items-start">
        {/* B. Recent Activity */}
        <Panel className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E5E3DE] px-5 py-4">
            <div>
              <h2 className="text-[13px] font-semibold text-[#111315]">
                Recent Activity
              </h2>
              <p className="mt-0.5 text-[12px] text-[#6C747B]">
                Latest document, research, and portfolio updates.
              </p>
            </div>
          </div>

          {recentActivity.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="text-[13px] font-medium text-[#24272C]">
                No workspace activity yet
              </p>
              <p className="mt-1 text-[12px] text-[#6C747B]">
                Add a startup or upload documents to start building your
                research desk.
              </p>
            </div>
          ) : (
            <ol className="divide-y divide-[#E5E3DE]">
              {recentActivity.map((item) => {
                const Icon =
                  item.kind === "document"
                    ? FileText
                    : item.kind === "research"
                      ? MessageSquareText
                      : Building2;

                return (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      className="flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-[#F4F2ED]/65"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E3DE] bg-[#FCFCFB] text-[#6C747B]">
                          <Icon size={14} />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-medium text-[#111315]">
                            {item.title}
                          </p>
                          <p className="truncate text-[12px] text-[#6C747B]">
                            {item.context}
                          </p>
                        </div>
                      </div>

                      <span className="shrink-0 text-[11.5px] tabular-nums text-[#8D969F]">
                        {formatDate(item.timestamp)}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          )}
        </Panel>

        {/* D. Needs Attention */}
        <Panel className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E5E3DE] px-5 py-4">
            <div>
              <h2 className="text-[13px] font-semibold text-[#111315]">
                Needs Attention
              </h2>
              <p className="mt-0.5 text-[12px] text-[#6C747B]">
                Actionable workflow and evidence items.
              </p>
            </div>
          </div>

          {attentionItems.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="text-[13px] font-medium text-[#1F6B54]">
                All clear
              </p>
              <p className="mt-1 text-[12px] text-[#6C747B]">
                No failed documents, expired turns, or missing evidence flags.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#E5E3DE]">
              {attentionItems.map((item) => (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    className="flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-[#F4F2ED]/65"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                          item.severity === "critical"
                            ? "border-[#C65D5D]/35 bg-[#C65D5D]/[0.06] text-[#A04444]"
                            : "border-[#C9A477]/50 bg-[#C9A477]/[0.08] text-[#8A6420]"
                        }`}
                      >
                        <AlertTriangle size={13} />
                      </span>

                      <div className="min-w-0">
                        <p className="truncate text-[12.5px] font-medium text-[#111315]">
                          {item.title}
                        </p>
                        <p className="truncate text-[11.5px] text-[#6C747B]">
                          {item.context}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10.5px] font-medium ${
                        item.severity === "critical"
                          ? "border-[#C65D5D]/35 text-[#A04444]"
                          : "border-[#C9A477]/55 text-[#8A6420]"
                      }`}
                    >
                      {item.actionLabel}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {/* C. Continue Research (recent/active subset only, not the full portfolio) */}
      <section aria-label="Continue research">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="type-overline text-[#6C747B]">CONTINUE RESEARCH</h2>
          <Link
            href="/workspace/startups"
            className="inline-flex items-center gap-1 text-[12px] font-medium text-[#24272C] hover:text-[#111315]"
          >
            View portfolio
            <ArrowUpRight size={13} />
          </Link>
        </div>

        {continueResearch.length === 0 ? (
          <Panel className="flex flex-col items-center justify-center px-5 py-8 text-center">
            <p className="text-[13px] font-medium text-[#24272C]">
              No active startups yet
            </p>
            <p className="mt-1 max-w-[420px] text-[12px] text-[#6C747B]">
              Add a startup to begin uploading documents and running research.
            </p>
            <Link
              href="/workspace/startups"
              className={`${primaryButtonClassName} mt-4`}
            >
              <Plus size={14} />
              Add Startup
            </Link>
          </Panel>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {continueResearch.map((snap) => {
              const latestConv = snap.conversations[0];
              const subtitle = latestConv
                ? latestConv.title
                : snap.documents.length > 0
                  ? `${snap.documents.length} ${snap.documents.length === 1 ? "document" : "documents"}`
                  : "Awaiting documents";

              return (
                <div
                  key={snap.startup.id}
                  className="flex flex-col justify-between rounded-xl border border-[#E5E3DE] bg-white p-4 shadow-[0_1px_2px_rgba(16,17,19,0.04)] transition-colors hover:border-[#C9A477]/70"
                >
                  <div>
                    <div className="flex items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E3DE] bg-[#F4F2ED] font-mono text-[11px] font-semibold text-[#111315]"
                      >
                        {getInitials(snap.startup.name)}
                      </span>
                      <div className="min-w-0">
                        <Link
                          href={`/workspace/startups/${snap.startup.id}`}
                          className="block truncate text-[13px] font-semibold text-[#111315] hover:underline"
                        >
                          {snap.startup.name}
                        </Link>
                        <p className="truncate text-[11px] text-[#8D969F]">
                          Last activity {formatDate(snap.lastActivityAt)}
                        </p>
                      </div>
                    </div>

                    <p className="mt-3 truncate text-[12px] text-[#6C747B]">
                      {subtitle}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center gap-2 border-t border-[#E5E3DE] pt-3">
                    <Link
                      href={`/workspace/startups/${snap.startup.id}/research`}
                      className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#111315] px-2.5 text-[11.5px] font-medium text-[#F4F2ED] transition-colors hover:bg-[#24272C]"
                    >
                      <MessageSquareText size={12} />
                      Research
                    </Link>
                    <Link
                      href={`/workspace/startups/${snap.startup.id}/documents`}
                      aria-label={`Upload documents for ${snap.startup.name}`}
                      title="Documents"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E3DE] bg-white text-[#24272C] transition-colors hover:bg-[#F4F2ED]"
                    >
                      <Upload size={13} />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </PageShell>
  );
}
