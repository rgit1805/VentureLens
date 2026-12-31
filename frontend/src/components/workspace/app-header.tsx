"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowUpRight,
  LoaderCircle,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from "lucide-react";

export type SidebarMode = "expanded" | "compact" | "hidden";

export type WorkspaceUser = {
  id: string;
  email: string;
  full_name: string | null;
  is_active: boolean;
};

// Ordered longest-prefix first so nested routes resolve to their own section.
const SECTIONS: Array<{ prefix: string; label: string }> = [
  { prefix: "/workspace/startups", label: "Startup portfolio" },
  { prefix: "/workspace/assistant", label: "Ask Anything" },
  { prefix: "/workspace/profile", label: "Profile" },
  { prefix: "/workspace", label: "Overview" },
];

function resolveSection(pathname: string): string {
  return (
    SECTIONS.find((section) => pathname.startsWith(section.prefix))?.label ??
    "Overview"
  );
}

type AppHeaderProps = {
  sidebarMode: SidebarMode;
  user: WorkspaceUser;
  mobileOpen: boolean;
  onOpenMobile: () => void;
  onToggleCompact: () => void;
  onHideSidebar: () => void;
  onShowSidebar: () => void;
};

export function AppHeader({
  sidebarMode,
  user,
  mobileOpen,
  onOpenMobile,
  onToggleCompact,
  onHideSidebar,
  onShowSidebar,
}: AppHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  const section = resolveSection(pathname);
  const displayName = user.full_name?.trim() || user.email;

  async function handleSignOut() {
    if (signingOut) return;

    setSigningOut(true);

    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Continue to the sign-in screen regardless of the network result.
    }

    router.replace("/login");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-20 flex h-[62px] items-center justify-between border-b border-[#E5E3DE] bg-[#FCFCFB]/95 px-4 backdrop-blur-md sm:px-6 lg:px-9">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobile}
          aria-label="Open workspace navigation"
          aria-expanded={mobileOpen}
          aria-controls="mobile-workspace-drawer"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#24272C] transition-colors hover:bg-[#EAEAE4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#24272C] lg:hidden"
        >
          <Menu size={19} />
        </button>

        {sidebarMode === "hidden" && (
          <button
            type="button"
            onClick={onShowSidebar}
            aria-label="Show sidebar"
            title="Show sidebar"
            className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#24272C] transition-colors hover:bg-[#EAEAE4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#24272C] lg:flex"
          >
            <PanelLeftOpen size={18} />
          </button>
        )}

        <nav
          aria-label="Breadcrumb"
          className="flex min-w-0 items-center gap-2 text-[11px] text-[#6C747B]"
        >
          <span className="hidden sm:inline">Workspace</span>

          <span aria-hidden="true" className="hidden text-[#C4CAD0] sm:inline">
            /
          </span>

          <span className="truncate font-medium text-[#101113]">
            {section}
          </span>
        </nav>
      </div>

      <div className="flex shrink-0 items-center gap-3 sm:gap-4">
        <div className="hidden items-center gap-2 text-[10px] tracking-[0.1em] text-[#6C747B] xl:flex">
          <span className="h-1.5 w-1.5 rounded-full bg-[#258568]" />
          EVIDENCE-LED RESEARCH

          <ArrowUpRight size={13} className="ml-1 text-[#8D969F]" />
        </div>

        <div className="hidden items-center gap-1 border-l border-[#E5E3DE] pl-3 lg:flex">
          {sidebarMode !== "hidden" && (
            <button
              type="button"
              onClick={onToggleCompact}
              aria-label={
                sidebarMode === "compact"
                  ? "Expand sidebar"
                  : "Use compact sidebar"
              }
              title={
                sidebarMode === "compact"
                  ? "Expand sidebar"
                  : "Compact sidebar"
              }
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[#6C747B] transition-colors hover:bg-[#EAEAE4] hover:text-[#24272C] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#24272C]"
            >
              {sidebarMode === "compact" ? (
                <PanelLeftOpen size={17} />
              ) : (
                <PanelLeftClose size={17} />
              )}
            </button>
          )}

          {sidebarMode !== "hidden" && (
            <button
              type="button"
              onClick={onHideSidebar}
              aria-label="Hide sidebar"
              title="Hide sidebar"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[#6C747B] transition-colors hover:bg-[#EAEAE4] hover:text-[#24272C] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#24272C]"
            >
              <X size={17} />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 border-l border-[#E5E3DE] pl-3 sm:gap-3">
          <span className="hidden max-w-[180px] truncate text-[11px] text-[#6C747B] md:inline">
            {displayName}
          </span>

          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            aria-label="Sign out"
            title="Sign out"
            className="inline-flex h-9 items-center gap-2 rounded-lg px-2.5 text-[12px] font-medium text-[#24272C] transition-colors hover:bg-[#EAEAE4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#24272C] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {signingOut ? (
              <LoaderCircle size={16} className="animate-spin" />
            ) : (
              <LogOut size={16} />
            )}

            <span className="hidden lg:inline">Sign out</span>
          </button>
        </div>
      </div>
    </header>
  );
}
