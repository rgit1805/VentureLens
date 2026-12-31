import type { Metadata } from "next";

import {
  StartupPortfolioClient,
  type PortfolioResearchStatus,
  type PortfolioStartupRow,
} from "@/components/workspace/startup-portfolio-client";
import { PageShell } from "@/components/workspace/ui";
import {
  listConversations,
  listDocuments,
  listStartups,
  type Startup,
} from "@/lib/api";

export const metadata: Metadata = {
  title: "Startup Portfolio",
};

// Reads the authenticated portfolio and real evidence/research status per request.
export const instant = false;

function deriveResearchStatus(
  completedDocs: number,
  processingDocs: number,
  conversationCount: number
): PortfolioResearchStatus {
  if (conversationCount > 0) return "active";
  if (completedDocs > 0) return "ready";
  if (processingDocs > 0) return "processing";
  return "no_evidence";
}

async function loadPortfolioRow(
  startup: Startup
): Promise<PortfolioStartupRow> {
  const [docsResult, convsResult] = await Promise.allSettled([
    listDocuments(startup.id),
    listConversations(startup.id, { limit: 1, offset: 0 }),
  ]);

  const docs = docsResult.status === "fulfilled" ? docsResult.value : [];
  const totalDocs = docs.length;
  const completedDocs = docs.filter(
    (doc) => doc.processing_status === "completed"
  ).length;
  const processingDocs = docs.filter(
    (doc) =>
      doc.processing_status === "pending" ||
      doc.processing_status === "processing"
  ).length;
  const conversationCount =
    convsResult.status === "fulfilled" ? convsResult.value.total : 0;

  return {
    startup,
    totalDocs,
    completedDocs,
    processingDocs,
    conversationCount,
    researchStatus: deriveResearchStatus(
      completedDocs,
      processingDocs,
      conversationCount
    ),
  };
}

export default async function StartupsPage() {
  const startups = await listStartups();
  const rows = await Promise.all(startups.map(loadPortfolioRow));

  return (
    <PageShell
      maxWidth="max-w-[1360px]"
      gap="gap-5"
      padding="px-4 py-4 sm:px-6 sm:py-5 lg:px-8"
    >
      <StartupPortfolioClient rows={rows} />
    </PageShell>
  );
}
