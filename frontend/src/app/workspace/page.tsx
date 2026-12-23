import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, BriefcaseBusiness } from "lucide-react";

import { listDocuments, listStartups } from "@/lib/api";
import { formatDate } from "@/lib/format";
import {
  EmptyState,
  Panel,
  PanelHeading,
  PageHeader,
  PageShell,
  secondaryButtonClassName,
} from "@/components/workspace/ui";

export const metadata: Metadata = {
  title: "Overview",
};

// Composes several authenticated reads, so the route renders per request.
export const instant = false;

function Metric({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: number;
  hint: string;
  tone?: "default" | "critical";
}) {
  return (
    <div className="rounded-xl border border-[#E5E3DE] bg-white px-5 py-4 shadow-[0_1px_2px_rgba(16,17,19,0.04),0_10px_28px_-16px_rgba(16,17,19,0.16)]">
      <p className="type-overline text-[#6C747B]">{label}</p>

      <p
        className={`mt-3 type-metric ${
          tone === "critical" && value > 0
            ? "text-[#A04444]"
            : "text-[#101113]"
        }`}
      >
        {value}
      </p>

      <p className="mt-1 type-caption text-[#8D969F]">{hint}</p>
    </div>
  );
}

function PipelineRow({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between px-5 py-3">
      <span className="type-body-sm text-[#24272C]">{label}</span>

      <span className="font-mono text-[13px] tabular-nums text-[#101113]">
        {value}
      </span>
    </div>
  );
}

export default async function WorkspacePage() {
  const startups = await listStartups();

  const documentsByStartup = await Promise.all(
    startups.map((startup) => listDocuments(startup.id))
  );
  const documents = documentsByStartup.flat();

  const processing = documents.filter(
    (document) =>
      document.processing_status === "pending" ||
      document.processing_status === "processing"
  ).length;
  const completed = documents.filter(
    (document) => document.processing_status === "completed"
  ).length;
  const failed = documents.filter(
    (document) => document.processing_status === "failed"
  ).length;

  const recentStartups = startups.slice(0, 5);

  return (
    <PageShell>
      <PageHeader
        overline="WORKSPACE"
        title="Portfolio overview"
        description="A live view of the companies and documents currently held in your research workspace."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Metric
          label="PORTFOLIO COMPANIES"
          value={startups.length}
          hint="Companies under review"
        />

        <Metric
          label="DOCUMENTS"
          value={documents.length}
          hint="Files on record"
        />

        <Metric
          label="IN PROCESSING"
          value={processing}
          hint="Queued or being ingested"
        />

        <Metric
          label="NEEDS ATTENTION"
          value={failed}
          hint="Processing failures"
          tone="critical"
        />
      </div>

      <Panel>
        <PanelHeading
          title="Portfolio companies"
          description="Most recently added first."
          action={
            <Link
              href="/workspace/startups"
              className={secondaryButtonClassName}
            >
              Manage portfolio
              <ArrowUpRight size={14} />
            </Link>
          }
        />

        {recentStartups.length === 0 ? (
          <div className="px-5 py-6">
            <EmptyState
              title="No companies yet"
              description="Add a startup to begin building evidence for a diligence process."
            >
              <Link
                href="/workspace/startups"
                className={secondaryButtonClassName}
              >
                Go to portfolio
              </Link>
            </EmptyState>
          </div>
        ) : (
          <ul className="divide-y divide-[#E5E3DE]">
            {recentStartups.map((startup) => (
              <li key={startup.id}>
                <Link
                  href={`/workspace/startups/${startup.id}`}
                  className="flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-[#EAEAE4]/60"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E3DE] bg-white text-[#6C747B]">
                      <BriefcaseBusiness size={15} />
                    </span>

                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium text-[#101113]">
                        {startup.name}
                      </p>

                      <p className="truncate type-caption text-[#6C747B]">
                        {[startup.industry, startup.stage]
                          .filter(Boolean)
                          .join(" · ") || "No sector or stage recorded"}
                      </p>
                    </div>
                  </div>

                  <span className="shrink-0 type-caption text-[#8D969F]">
                    {formatDate(startup.created_at)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel>
        <PanelHeading
          title="Document pipeline"
          description="Processing status across every document on record."
        />

        <div className="divide-y divide-[#E5E3DE]">
          <PipelineRow label="Completed" value={completed} />
          <PipelineRow label="In processing" value={processing} />
          <PipelineRow label="Failed" value={failed} />
        </div>
      </Panel>
    </PageShell>
  );
}
