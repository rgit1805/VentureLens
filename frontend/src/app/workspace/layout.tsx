import type { ReactNode } from "react";

import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { verifySession } from "@/lib/dal";

// The session must be verified before any workspace chrome renders, so this
// route is intentionally blocking rather than prerendering a static shell.
export const instant = false;

export default async function WorkspaceLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await verifySession();

  return <WorkspaceShell user={user}>{children}</WorkspaceShell>;
}
