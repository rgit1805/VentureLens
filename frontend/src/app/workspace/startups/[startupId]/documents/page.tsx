import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MessageSquareText } from "lucide-react";

import { DocumentStatusPoller } from "@/components/workspace/document-status-poller";
import { DocumentsWorkspaceClient } from "@/components/workspace/documents-workspace-client";
import {
  PageShell,
  secondaryButtonClassName,
} from "@/components/workspace/ui";
import {
  BackendError,
  getStartup,
  listDocuments,
  type Startup,
} from "@/lib/api";

export const metadata: Metadata = {
  title: "Documents",
};

// Reads the authenticated document list per request.
export const instant = false;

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

export default async function DocumentsPage({
  params,
}: {
  params: Promise<{ startupId: string }>;
}) {
  const { startupId } = await params;
  const startup = await loadStartup(startupId);
  const documents = await listDocuments(startupId);
  const hasActiveProcessing = documents.some(
    (document) =>
      document.processing_status === "pending" ||
      document.processing_status === "processing"
  );

  return (
    <PageShell
      maxWidth="max-w-[1360px]"
      gap="gap-5"
      padding="px-4 py-4 sm:px-6 sm:py-5 lg:px-8"
    >
      <DocumentStatusPoller active={hasActiveProcessing} />

      <header className="flex flex-col gap-3 border-b border-[#E5E3DE] pb-3.5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#8D969F]">
            <Link
              href="/workspace/startups"
              className="transition-colors hover:text-[#111315]"
            >
              Startup Portfolio
            </Link>
            <span aria-hidden="true">/</span>
            <Link
              href={`/workspace/startups/${startup.id}`}
              className="truncate transition-colors hover:text-[#111315]"
            >
              {startup.name}
            </Link>
            <span aria-hidden="true">/</span>
            <span className="text-[#6C747B]">Documents</span>
          </div>

          <h1 className="mt-1 font-editorial text-[clamp(1.4rem,2.2vw,1.85rem)] leading-tight tracking-[-0.03em] text-[#111315]">
            Documents
          </h1>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Link
            href={`/workspace/startups/${startup.id}`}
            className={secondaryButtonClassName}
          >
            <ArrowLeft size={14} />
            Overview
          </Link>

          <Link
            href={`/workspace/startups/${startup.id}/research`}
            className={secondaryButtonClassName}
          >
            <MessageSquareText size={14} />
            Research Assistant
          </Link>
        </div>
      </header>

      <DocumentsWorkspaceClient startupId={startup.id} documents={documents} />
    </PageShell>
  );
}
