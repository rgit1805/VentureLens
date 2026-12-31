
"use client";

import type { ReactNode } from "react";
import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BookOpen,
  BriefcaseBusiness,
  ChartNoAxesCombined,
  Fingerprint,
  Layers3,
  MessageCircle,
  UserRound,
  X,
} from "lucide-react";

import {
  AppHeader,
  type SidebarMode,
  type WorkspaceUser,
} from "./app-header";
import { WorkspaceBackNav } from "./workspace-back-nav";

const STORAGE_KEY = "venturelens-sidebar-mode";
const SIDEBAR_EVENT = "venturelens-sidebar-change";

const primaryNavigation = [
  { label: "Overview", href: "/workspace", icon: Layers3 },
  { label: "Startup portfolio", href: "/workspace/startups", icon: BriefcaseBusiness },
  { label: "Ask Anything", href: "/workspace/assistant", icon: MessageCircle },
  { label: "Profile", href: "/workspace/profile", icon: UserRound },
];

const plannedNavigation = [
  { label: "Financial analysis", icon: ChartNoAxesCombined },
  { label: "Market intelligence", icon: Activity },
  { label: "Investment thesis", icon: BookOpen },
];

function isActivePath(pathname: string, href: string): boolean {
  if (href === "/workspace") {
    return pathname === "/workspace";
  }

  return pathname === href || pathname.startsWith(`${href}/`);
}

// External store: browser localStorage is the source of truth.
function getSidebarModeSnapshot(): SidebarMode {
  try {
    const savedMode = window.localStorage.getItem(STORAGE_KEY);

    if (
      savedMode === "expanded" ||
      savedMode === "compact" ||
      savedMode === "hidden"
    ) {
      return savedMode;
    }
  } catch {
    // Fall back to the expanded sidebar.
  }

  return "expanded";
}

// Server and initial hydration both use the same default.
function getServerSidebarModeSnapshot(): SidebarMode {
  return "expanded";
}

function subscribeToSidebarMode(callback: () => void) {
  window.addEventListener(SIDEBAR_EVENT, callback);
  window.addEventListener("storage", callback);

  return () => {
    window.removeEventListener(SIDEBAR_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function updateSidebarMode(mode: SidebarMode) {
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // The controls remain usable if storage is unavailable.
  }

  window.dispatchEvent(new Event(SIDEBAR_EVENT));
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      href="/"
      aria-label="VentureLens home"
      className={`flex min-w-0 items-center ${
        compact ? "justify-center" : "gap-3"
      }`}
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/[0.07] text-[#C4CAD0]">
        <Fingerprint size={21} strokeWidth={1.6} />
      </span>

      {!compact && (
        <span className="min-w-0">
          <span className="block text-[15px] font-semibold tracking-[0.02em] text-[#F3F2EE]">
            VentureLens
          </span>

          <span className="mt-0.5 block whitespace-nowrap text-[9px] tracking-[0.2em] text-[#8D969F]">
            INVESTMENT INTELLIGENCE
          </span>
        </span>
      )}
    </Link>
  );
}

function NavigationLink({
  item,
  compact,
  onNavigate,
}: {
  item: (typeof primaryNavigation)[number];
  compact: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const Icon = item.icon;
  const active = isActivePath(pathname, item.href);

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      title={compact ? item.label : undefined}
      className={`group relative flex min-h-11 items-center rounded-lg transition-all duration-200 ${
        compact ? "justify-center px-2" : "gap-3 px-3"
      } ${
        active
          ? "bg-[#C4CAD0]/12 text-[#F3F2EE]"
          : "text-[#8D969F] hover:bg-white/[0.06] hover:text-[#F3F2EE]"
      }`}
    >
      {active && (
        <span className="absolute bottom-2 left-0 top-2 w-[2px] rounded-full bg-[#C4CAD0]" />
      )}

      <Icon size={17} strokeWidth={1.7} className="shrink-0" />

      {!compact && (
        <>
          <span className="truncate text-[12px]">{item.label}</span>

          {active && (
            <span className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-[#C4CAD0]" />
          )}
        </>
      )}
    </Link>
  );
}

function PlannedLink({
  item,
  compact,
}: {
  item: (typeof plannedNavigation)[number];
  compact: boolean;
}) {
  const Icon = item.icon;

  return (
    <div
      aria-disabled="true"
      title={`${item.label} — planned feature`}
      className={`flex min-h-11 cursor-not-allowed items-center rounded-lg text-[#8D969F]/60 transition-colors ${
        compact ? "justify-center px-2" : "gap-3 px-3"
      }`}
    >
      <Icon size={17} strokeWidth={1.6} className="shrink-0" />

      {!compact && (
        <span className="truncate text-[12px]">{item.label}</span>
      )}
    </div>
  );
}

function SidebarContent({
  compact = false,
  onNavigate,
}: {
  compact?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <>
      <div
        className={`border-b border-white/[0.08] py-6 ${
          compact ? "flex justify-center px-2" : "px-6"
        }`}
      >
        <Brand compact={compact} />
      </div>

      <div className="workspace-sidebar-scroll flex-1 overflow-y-auto px-3 py-7">
        {!compact && (
          <p className="mb-3 px-3 text-[9px] font-semibold tracking-[0.2em] text-[#8D969F]">
            WORKSPACE
          </p>
        )}

        <nav aria-label="Workspace navigation" className="space-y-1">
          {primaryNavigation.map((item) => (
            <NavigationLink
              key={item.label}
              item={item}
              compact={compact}
              onNavigate={onNavigate}
            />
          ))}
        </nav>

        <div
          className={`mb-3 mt-9 flex items-center ${
            compact ? "justify-center" : "justify-between px-3"
          }`}
        >
          {!compact && (
            <>
              <p className="text-[9px] font-semibold tracking-[0.2em] text-[#8D969F]">
                INTELLIGENCE
              </p>

              <span className="rounded border border-white/15 px-1.5 py-0.5 text-[8px] tracking-wider text-[#8D969F]">
                PLANNED
              </span>
            </>
          )}

          {compact && (
            <span
              className="h-px w-7 bg-white/15"
              aria-hidden="true"
            />
          )}
        </div>

        <nav aria-label="Planned workspace areas" className="space-y-1">
          {plannedNavigation.map((item) => (
            <PlannedLink
              key={item.label}
              item={item}
              compact={compact}
            />
          ))}
        </nav>
      </div>

      <div className="border-t border-white/[0.08] p-4">
        {!compact ? (
          <>
            <div className="flex items-start gap-3 px-1">
              <span className="mt-0.5 shrink-0 text-[#C4CAD0]">
                <Fingerprint size={16} />
              </span>

              <div>
                <p className="text-[11px] font-medium text-[#F3F2EE]">
                  Built for conviction.
                </p>

                <p className="mt-1 text-[10px] leading-[1.8] text-[#8D969F]">
                  Research grounded in evidence. Decisions guided by
                  people.
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-white/[0.08] px-1 pt-4 text-[9px] tracking-wider text-[#8D969F]">
              <span>VENTURELENS</span>
              <span>V 0.1</span>
            </div>
          </>
        ) : (
          <div
            className="flex justify-center py-2 text-[#C4CAD0]"
            title="Built for conviction"
          >
            <Fingerprint size={18} />
          </div>
        )}
      </div>
    </>
  );
}

function Sidebar({
  mode,
  onNavigate,
}: {
  mode: Exclude<SidebarMode, "hidden">;
  onNavigate: () => void;
}) {
  const compact = mode === "compact";

  return (
    <aside
      aria-label="Desktop workspace sidebar"
      className={`fixed inset-y-0 left-0 z-30 hidden flex-col overflow-hidden border-r border-white/[0.07] bg-[#101113] text-[#F3F2EE] transition-[width] duration-300 ease-in-out lg:flex ${
        compact ? "w-[76px]" : "w-[264px]"
      }`}
    >
      <SidebarContent
        compact={compact}
        onNavigate={onNavigate}
      />
    </aside>
  );
}

function MobileDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  return (
    <>
      <button
        type="button"
        aria-label="Close navigation menu"
        tabIndex={open ? 0 : -1}
        onClick={onClose}
        className={`fixed inset-0 z-40 bg-[#101113]/60 backdrop-blur-[2px] transition-opacity duration-300 lg:hidden ${
          open
            ? "pointer-events-auto opacity-100"
            : "pointer-events-none opacity-0"
        }`}
      />

      <aside
        id="mobile-workspace-drawer"
        aria-label="Mobile workspace navigation"
        aria-hidden={!open}
        className={`fixed inset-y-0 left-0 z-50 flex w-[min(88vw,320px)] flex-col border-r border-white/[0.08] bg-[#101113] text-[#F3F2EE] shadow-2xl transition-transform duration-300 ease-out lg:hidden ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-5">
          <Brand />

          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation"
            tabIndex={open ? 0 : -1}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#C4CAD0] transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#C4CAD0]"
          >
            <X size={19} />
          </button>
        </div>

        <SidebarContent onNavigate={onClose} />
      </aside>
    </>
  );
}

export function WorkspaceShell({
  user,
  children,
}: {
  user: WorkspaceUser;
  children: ReactNode;
}) {
  const sidebarMode = useSyncExternalStore(
    subscribeToSidebarMode,
    getSidebarModeSnapshot,
    getServerSidebarModeSnapshot
  );

  const [mobileOpen, setMobileOpen] = useState(false);

  function toggleCompactMode() {
    updateSidebarMode(
      sidebarMode === "compact" ? "expanded" : "compact"
    );
  }

  function hideSidebar() {
    updateSidebarMode("hidden");
  }

  function showSidebar() {
    updateSidebarMode("expanded");
  }

  const sidebarVisible = sidebarMode !== "hidden";

  return (
    <div className="workspace-background min-h-screen">
      {sidebarVisible && (
        <Sidebar
          mode={sidebarMode}
          onNavigate={() => setMobileOpen(false)}
        />
      )}

      <MobileDrawer
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
      />

      <div
        className={`min-h-screen transition-[margin] duration-300 ease-in-out ${
          sidebarMode === "expanded"
            ? "lg:ml-[264px]"
            : sidebarMode === "compact"
              ? "lg:ml-[76px]"
              : "lg:ml-0"
        }`}
      >
        <AppHeader
          sidebarMode={sidebarMode}
          user={user}
          mobileOpen={mobileOpen}
          onOpenMobile={() => setMobileOpen(true)}
          onToggleCompact={toggleCompactMode}
          onHideSidebar={hideSidebar}
          onShowSidebar={showSidebar}
        />

        <main>
          <WorkspaceBackNav />
          {children}
        </main>
      </div>
    </div>
  );
}
