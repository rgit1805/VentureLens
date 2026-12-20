import type { Metadata } from "next";
import Link from "next/link";

import {
  EmptyState,
  PageShell,
  secondaryButtonClassName,
} from "@/components/workspace/ui";

/* ------------------------------------------------------------------ *
 * 404 for the workspace segment. Renders inside the workspace shell
 * for unknown company, document, and workspace routes.
 * ------------------------------------------------------------------ */

export const metadata: Metadata = {
  title: "Not found",
};

export default function WorkspaceNotFound() {
  return (
    <PageShell>
      <EmptyState
        title="That record is not available"
        description="The company, document, or page you requested does not exist in this workspace, or it belongs to another account."
      >
        <Link href="/workspace/startups" className={secondaryButtonClassName}>
          Back to startup portfolio
        </Link>
      </EmptyState>
    </PageShell>
  );
}
