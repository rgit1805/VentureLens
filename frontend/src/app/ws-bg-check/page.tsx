import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import type { WorkspaceUser } from "@/components/workspace/app-header";
import {
  EmptyState,
  Panel,
  PanelHeading,
  PageHeader,
  PageShell,
  secondaryButtonClassName,
} from "@/components/workspace/ui";

// TEMPORARY visual-verification route. Deleted once the background is approved.
export const metadata = { title: "Background check" };

const user: WorkspaceUser = {
  id: "preview-user",
  email: "preview@venturelens.local",
  full_name: "Preview Analyst",
  is_active: true,
};

function Metric({
  label,
  value,
  hint,
}: {
  label: string;
  value: number;
  hint: string;
}) {
  return (
    <div className="rounded-xl border border-[#E5E3DE] bg-white px-5 py-4 shadow-[0_1px_2px_rgba(16,17,19,0.04),0_10px_28px_-16px_rgba(16,17,19,0.16)]">
      <p className="type-overline text-[#6C747B]">{label}</p>
      <p className="mt-3 type-metric text-[#101113]">{value}</p>
      <p className="mt-1 type-caption text-[#8D969F]">{hint}</p>
    </div>
  );
}

export default function BackgroundCheckPage() {
  return (
    <WorkspaceShell user={user}>
      <PageShell>
        <PageHeader
          overline="WORKSPACE"
          title="Portfolio overview"
          description="A live view of the companies and documents currently held in your research workspace."
        />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Metric label="PORTFOLIO COMPANIES" value={1} hint="Companies under review" />
          <Metric label="DOCUMENTS" value={0} hint="Files on record" />
          <Metric label="IN PROCESSING" value={0} hint="Queued or being ingested" />
          <Metric label="NEEDS ATTENTION" value={0} hint="Processing failures" />
        </div>

        <Panel>
          <PanelHeading
            title="Portfolio companies"
            description="Most recently added first."
            action={
              <span className={secondaryButtonClassName}>Manage portfolio</span>
            }
          />
          <div className="px-5 py-6">
            <EmptyState
              title="No companies yet"
              description="Add a startup to begin building evidence for a diligence process."
            />
          </div>
        </Panel>

        <Panel>
          <PanelHeading
            title="Document pipeline"
            description="Processing status across every document on record."
          />
          <div className="divide-y divide-[#E5E3DE]">
            <div className="flex items-center justify-between px-5 py-3">
              <span className="type-body-sm text-[#24272C]">Completed</span>
              <span className="font-mono text-[13px] text-[#101113]">0</span>
            </div>
            <div className="flex items-center justify-between px-5 py-3">
              <span className="type-body-sm text-[#24272C]">In processing</span>
              <span className="font-mono text-[13px] text-[#101113]">0</span>
            </div>
            <div className="flex items-center justify-between px-5 py-3">
              <span className="type-body-sm text-[#24272C]">Failed</span>
              <span className="font-mono text-[13px] text-[#101113]">0</span>
            </div>
          </div>
        </Panel>
      </PageShell>
    </WorkspaceShell>
  );
}
