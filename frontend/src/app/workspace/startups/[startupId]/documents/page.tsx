import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileText } from "lucide-react";

import {
  BackendError,
  getStartup,
  listDocuments,
  type Startup,
} from "@/lib/api";
import { formatDate } from "@/lib/format";
import { DocumentUploadForm } from "@/components/workspace/document-upload-form";
import {
  EmptyState,
  Panel,
  PanelHeading,
  PageHeader,
  PageShell,
  StatusPill,
  secondaryButtonClassName,
} from "@/components/workspace/ui";

export const metadata: Metadata = {
  title: "Document intelligence",
};

// Reads the authenticated document list, so the route renders per request.
export const instant = false;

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

export default async function DocumentsPage({
  params,
}: {
  params: Promise<{ startupId: string }>;
}) {
  const { startupId } = await params;
  const startup = await loadStartup(startupId);
  const documents = await listDocuments(startupId);

  return (
    <PageShell>
      <PageHeader
        overline="DOCUMENT INTELLIGENCE"
        title={startup.name}
        description="Source documents attached to this company. Uploaded files are processed in the background and become available to research once ingestion completes."
        actions={
          <Link
            href={`/workspace/startups/${startup.id}`}
            className={secondaryButtonClassName}
          >
            <ArrowLeft size={14} />
            Company overview
          </Link>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] lg:items-start">
        <Panel>
          <PanelHeading
            title="Files"
            description={
              documents.length === 1
                ? "1 file on record."
                : `${documents.length} files on record.`
            }
          />

          {documents.length === 0 ? (
            <div className="px-5 py-6">
              <EmptyState
                title="No documents yet"
                description="Upload a source document to start building the evidence base for this company."
              />
            </div>
          ) : (
            <ul className="divide-y divide-[#E2E1DB]">
              {documents.map((document) => (
                <li key={document.id}>
                  <Link
                    href={`/workspace/startups/${startup.id}/documents/${document.id}`}
                    className="flex items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-[#EAEAE4]/60"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E2E1DB] bg-white text-[#6C747B]">
                        <FileText size={15} />
                      </span>

                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-[#101113]">
                          {document.filename}
                        </p>

                        <p className="truncate type-caption text-[#6C747B]">
                          {document.file_type.toUpperCase()} ·{" "}
                          {formatDate(document.created_at)}
                        </p>
                      </div>
                    </div>

                    <StatusPill status={document.processing_status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel>
          <PanelHeading
            title="Upload a document"
            description="PDF, DOCX, or TXT up to 25 MB."
          />

          <DocumentUploadForm startupId={startup.id} />
        </Panel>
      </div>
    </PageShell>
  );
}
