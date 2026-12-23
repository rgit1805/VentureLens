import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight, ExternalLink } from "lucide-react";

import {
  BackendError,
  getStartup,
  listDocuments,
  type Startup,
} from "@/lib/api";
import { formatDate } from "@/lib/format";
import { DeleteStartupButton } from "@/components/workspace/delete-startup-button";
import { StartupForm } from "@/components/workspace/startup-form";
import {
  Panel,
  PanelHeading,
  PageHeader,
  PageShell,
  secondaryButtonClassName,
} from "@/components/workspace/ui";

export const metadata: Metadata = {
  title: "Startup overview",
};

// Reads a single company record, so the route renders per request.
export const instant = false;

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-b border-[#E5E3DE] px-5 py-3.5 last:border-b-0 sm:flex-row sm:items-baseline sm:gap-6">
      <dt className="w-[128px] shrink-0 type-overline text-[#6C747B]">
        {label}
      </dt>

      <dd className="min-w-0 flex-1 type-body-sm text-[#24272C]">{children}</dd>
    </div>
  );
}

async function loadStartup(startupId: string): Promise<Startup> {
  try {
    return await getStartup(startupId);
  } catch (error) {
    // Unknown ids return 404; malformed ids fail validation with 422. Both
    // describe an address that does not resolve to a company.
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

  const documents = await listDocuments(startupId);
  const completed = documents.filter(
    (document) => document.processing_status === "completed"
  ).length;
  const inProcessing = documents.filter(
    (document) =>
      document.processing_status === "pending" ||
      document.processing_status === "processing"
  ).length;
  const failed = documents.filter(
    (document) => document.processing_status === "failed"
  ).length;

  const summary = [startup.industry, startup.stage].filter(Boolean).join(" · ");

  return (
    <PageShell>
      <PageHeader
        overline="STARTUP"
        title={startup.name}
        description={summary || "No sector or stage recorded."}
        actions={
          <>
            {startup.website && (
              <a
                href={startup.website}
                target="_blank"
                rel="noreferrer noopener"
                className={secondaryButtonClassName}
              >
                Website
                <ExternalLink size={14} />
              </a>
            )}

            <DeleteStartupButton
              startupId={startup.id}
              startupName={startup.name}
            />
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] lg:items-start">
        <div className="flex flex-col gap-6">
          <Panel>
            <PanelHeading title="Company profile" />

            <dl>
              <DetailRow label="NAME">{startup.name}</DetailRow>

              <DetailRow label="SECTOR">
                {startup.industry || "Not recorded"}
              </DetailRow>

              <DetailRow label="STAGE">
                {startup.stage || "Not recorded"}
              </DetailRow>

              <DetailRow label="WEBSITE">
                {startup.website ? (
                  <a
                    href={startup.website}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1.5 text-[#24272C] underline decoration-[#C4CAD0] underline-offset-2 transition-colors hover:decoration-[#24272C]"
                  >
                    {startup.website}
                    <ExternalLink size={12} />
                  </a>
                ) : (
                  "Not recorded"
                )}
              </DetailRow>

              <DetailRow label="DESCRIPTION">
                {startup.description ? (
                  <span className="leading-relaxed">{startup.description}</span>
                ) : (
                  "Not recorded"
                )}
              </DetailRow>

              <DetailRow label="ADDED">
                {formatDate(startup.created_at)}
              </DetailRow>

              <DetailRow label="UPDATED">
                {formatDate(startup.updated_at)}
              </DetailRow>
            </dl>
          </Panel>

          <Panel>
            <PanelHeading
              title="Edit details"
              description="Changes update the company record immediately."
            />

            <StartupForm mode="edit" startup={startup} />
          </Panel>
        </div>

        <div className="flex flex-col gap-6">
          <Panel>
            <PanelHeading
              title="Documents"
              description={
                documents.length === 1
                  ? "1 file on record."
                  : `${documents.length} files on record.`
              }
            />

            <dl>
              <DetailRow label="COMPLETED">{completed}</DetailRow>

              <DetailRow label="IN PROCESSING">{inProcessing}</DetailRow>

              <DetailRow label="FAILED">{failed}</DetailRow>
            </dl>

            <div className="border-t border-[#E5E3DE] px-5 py-4">
              <Link
                href={`/workspace/startups/${startup.id}/documents`}
                className={`${secondaryButtonClassName} w-full`}
              >
                Open document intelligence
                <ArrowUpRight size={14} />
              </Link>
            </div>
          </Panel>

          <Panel>
            <PanelHeading
              title="Research"
              description="Ask evidence-backed questions grounded in this company's documents."
            />

            <div className="px-5 py-4">
              <Link
                href={`/workspace/startups/${startup.id}/research`}
                className={`${secondaryButtonClassName} w-full`}
              >
                Open research
                <ArrowUpRight size={14} />
              </Link>
            </div>
          </Panel>
        </div>
      </div>
    </PageShell>
  );
}
