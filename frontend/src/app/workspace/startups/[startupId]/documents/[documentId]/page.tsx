import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import {
  BackendError,
  getDocument,
  getStartup,
  type Startup,
  type StartupDocument,
} from "@/lib/api";
import { DeleteDocumentButton } from "@/components/workspace/delete-document-button";
import { DocumentStatusPoller } from "@/components/workspace/document-status-poller";
import { formatDate } from "@/lib/format";
import {
  Panel,
  PanelHeading,
  PageHeader,
  PageShell,
  StatusPill,
  secondaryButtonClassName,
} from "@/components/workspace/ui";

export const metadata: Metadata = {
  title: "Document",
};

// Reads a single document record, so the route renders per request.
export const instant = false;

type DocumentRouteParams = {
  startupId: string;
  documentId: string;
};

async function loadContext({
  startupId,
  documentId,
}: DocumentRouteParams): Promise<{ startup: Startup; document: StartupDocument }> {
  try {
    const [startup, document] = await Promise.all([
      getStartup(startupId),
      getDocument(startupId, documentId),
    ]);

    return { startup, document };
  } catch (error) {
    // Unknown ids return 404; malformed ids fail validation with 422. Both
    // describe an address that does not resolve to a document.
    if (
      error instanceof BackendError &&
      (error.status === 404 || error.status === 422)
    ) {
      notFound();
    }

    throw error;
  }
}

export default async function DocumentDetailPage({
  params,
}: {
  params: Promise<DocumentRouteParams>;
}) {
  const routeParams = await params;
  const { startup, document } = await loadContext(routeParams);
  const isActiveProcessing =
    document.processing_status === "pending" ||
    document.processing_status === "processing";

  return (
    <PageShell>
      <DocumentStatusPoller active={isActiveProcessing} />
      <PageHeader
        overline="DOCUMENT"
        title={document.filename}
        description={`${document.file_type.toUpperCase()} · ${startup.name}`}
        actions={
          <div className="flex flex-wrap items-start gap-3">
            <Link
              href={`/workspace/startups/${startup.id}/documents`}
              className={secondaryButtonClassName}
            >
              <ArrowLeft size={14} />
              All documents
            </Link>

            <DeleteDocumentButton
              startupId={startup.id}
              documentId={document.id}
              filename={document.filename}
            />
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] lg:items-start">
        <Panel>
          <PanelHeading
            title="Processing"
            description="Ingestion status reported by the background processor."
          />

          <dl className="divide-y divide-[#E5E3DE]">
            <div className="flex flex-col gap-1 px-5 py-3.5 sm:flex-row sm:items-baseline sm:gap-6">
              <dt className="w-[128px] shrink-0 type-overline text-[#6C747B]">
                STATUS
              </dt>

              <dd className="min-w-0 flex-1">
                <StatusPill status={document.processing_status} />
              </dd>
            </div>

            <div className="flex flex-col gap-1 px-5 py-3.5 sm:flex-row sm:items-baseline sm:gap-6">
              <dt className="w-[128px] shrink-0 type-overline text-[#6C747B]">
                FILE TYPE
              </dt>

              <dd className="min-w-0 flex-1 type-body-sm text-[#24272C]">
                {document.file_type.toUpperCase()}
              </dd>
            </div>

            <div className="flex flex-col gap-1 px-5 py-3.5 sm:flex-row sm:items-baseline sm:gap-6">
              <dt className="w-[128px] shrink-0 type-overline text-[#6C747B]">
                UPLOADED
              </dt>

              <dd className="min-w-0 flex-1 type-body-sm text-[#24272C]">
                {formatDate(document.created_at)}
              </dd>
            </div>

            <div className="flex flex-col gap-1 px-5 py-3.5 sm:flex-row sm:items-baseline sm:gap-6">
              <dt className="w-[128px] shrink-0 type-overline text-[#6C747B]">
                UPDATED
              </dt>

              <dd className="min-w-0 flex-1 type-body-sm text-[#24272C]">
                {formatDate(document.updated_at)}
              </dd>
            </div>
          </dl>

          {document.processing_error && (
            <div className="border-t border-[#E5E3DE] px-5 py-4">
              <p className="type-overline text-[#6C747B]">PROCESSING ERROR</p>

              <p
                role="alert"
                className="mt-2 rounded-lg border border-[#C65D5D]/35 bg-[#C65D5D]/[0.06] px-4 py-3 type-body-sm text-[#A04444]"
              >
                {document.processing_error}
              </p>
            </div>
          )}
        </Panel>

        <Panel>
          <PanelHeading title="Extracted content" />

          <div className="px-5 py-4">
            <p className="type-body-sm text-[#6C747B]">
              This build does not expose an endpoint for document text or
              previews. Processing status and the citations returned by research
              are the available views of this file.
            </p>

            <Link
              href={`/workspace/startups/${startup.id}/research`}
              className={`${secondaryButtonClassName} mt-4 w-full`}
            >
              Ask about this company
            </Link>
          </div>
        </Panel>
      </div>
    </PageShell>
  );
}
