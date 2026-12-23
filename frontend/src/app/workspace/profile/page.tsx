import type { Metadata } from "next";

import { verifySession } from "@/lib/dal";
import { Panel, PanelHeading, PageHeader, PageShell } from "@/components/workspace/ui";

export const metadata: Metadata = {
  title: "Profile",
};

// Reads the authenticated account, so the route renders per request.
export const instant = false;

function DetailRow({ label, children }: { label: string; children: string }) {
  return (
    <div className="flex flex-col gap-1 border-b border-[#E5E3DE] px-5 py-3.5 last:border-b-0 sm:flex-row sm:items-baseline sm:gap-6">
      <dt className="w-[128px] shrink-0 type-overline text-[#6C747B]">
        {label}
      </dt>

      <dd className="min-w-0 flex-1 break-words type-body-sm text-[#24272C]">
        {children}
      </dd>
    </div>
  );
}

export default async function ProfilePage() {
  const user = await verifySession();

  return (
    <PageShell>
      <PageHeader
        overline="ACCOUNT"
        title="Profile"
        description="The account currently signed in to this workspace."
      />

      <Panel>
        <PanelHeading title="Account details" />

        <dl>
          <DetailRow label="NAME">{user.full_name?.trim() || "Not set"}</DetailRow>

          <DetailRow label="EMAIL">{user.email}</DetailRow>

          <DetailRow label="ACCOUNT ID">{user.id}</DetailRow>

          <DetailRow label="STATUS">
            {user.is_active ? "Active" : "Inactive"}
          </DetailRow>
        </dl>
      </Panel>

      <p className="type-caption text-[#6C747B]">
        Profile editing is not available in this build.
      </p>
    </PageShell>
  );
}
