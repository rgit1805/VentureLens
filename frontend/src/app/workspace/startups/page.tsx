import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, BriefcaseBusiness } from "lucide-react";

import { listStartups } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { StartupForm } from "@/components/workspace/startup-form";
import {
  EmptyState,
  Panel,
  PanelHeading,
  PageHeader,
  PageShell,
} from "@/components/workspace/ui";

export const metadata: Metadata = {
  title: "Startup portfolio",
};

// Reads the authenticated portfolio, so the route renders per request.
export const instant = false;

export default async function StartupsPage() {
  const startups = await listStartups();

  return (
    <PageShell>
      <PageHeader
        overline="PORTFOLIO"
        title="Startup portfolio"
        description="Every company held in your research workspace. Open a company to review its documents and evidence."
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] lg:items-start">
        <Panel>
          <PanelHeading
            title="Companies"
            description={
              startups.length === 1
                ? "1 company under review."
                : `${startups.length} companies under review.`
            }
          />

          {startups.length === 0 ? (
            <div className="px-5 py-6">
              <EmptyState
                title="No companies yet"
                description="Add your first startup to begin building an evidence base for diligence."
              />
            </div>
          ) : (
            <ul className="divide-y divide-[#E5E3DE]">
              {startups.map((startup) => (
                <li key={startup.id}>
                  <Link
                    href={`/workspace/startups/${startup.id}`}
                    className="flex items-start justify-between gap-4 px-5 py-4 transition-colors hover:bg-[#EAEAE4]/60"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E3DE] bg-white text-[#6C747B]">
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

                    <div className="flex shrink-0 items-center gap-3">
                      <span className="type-caption text-[#8D969F]">
                        {formatDate(startup.created_at)}
                      </span>

                      <ArrowUpRight size={14} className="text-[#8D969F]" />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel>
          <PanelHeading
            title="Add a startup"
            description="Create a company record to start collecting evidence."
          />

          <StartupForm mode="create" />
        </Panel>
      </div>
    </PageShell>
  );
}
