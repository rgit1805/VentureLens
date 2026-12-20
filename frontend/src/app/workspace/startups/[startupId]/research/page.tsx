import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { BackendError, getStartup, type Startup } from "@/lib/api";
import { QuestionPanel } from "@/components/workspace/question-panel";
import { PageHeader, PageShell, secondaryButtonClassName } from "@/components/workspace/ui";

export const metadata: Metadata = {
  title: "Research",
};

// Verifies the company before rendering, so the route renders per request.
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

export default async function ResearchPage({
  params,
}: {
  params: Promise<{ startupId: string }>;
}) {
  const { startupId } = await params;
  const startup = await loadStartup(startupId);

  return (
    <PageShell>
      <PageHeader
        overline="RESEARCH"
        title={startup.name}
        description="Ask questions answered only from this company's processed documents. Every claim is cited; when the documents do not support an answer, the result is reported as insufficient evidence."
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

      <section className="flex flex-col gap-4">
        <div>
          <h2 className="text-[13px] font-semibold text-[#101113]">
            Ask a question
          </h2>

          <p className="mt-1 max-w-[620px] type-caption text-[#6C747B]">
            Answers depend on documents that have finished processing.
          </p>
        </div>

        <QuestionPanel startupId={startup.id} />
      </section>
    </PageShell>
  );
}
