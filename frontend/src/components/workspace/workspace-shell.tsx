
"use client";

import type { ReactNode } from "react";
import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  BookOpen,
  BriefcaseBusiness,
  ChartNoAxesCombined,
  FileSearch,
  Fingerprint,
  Layers3,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  Workflow,
  X,
} from "lucide-react";

type SidebarMode = "expanded" | "compact" | "hidden";

const STORAGE_KEY = "venturelens-sidebar-mode";
const SIDEBAR_EVENT = "venturelens-sidebar-change";

const primaryNavigation = [
  { label: "Overview", href: "#overview", icon: Layers3 },
  { label: "Research workflow", href: "#method", icon: Workflow },
  { label: "Evidence standard", href: "#principles", icon: ShieldCheck },
];

const plannedNavigation = [
  { label: "Startup portfolio", icon: BriefcaseBusiness },
  { label: "Document intelligence", icon: FileSearch },
  { label: "Financial analysis", icon: ChartNoAxesCombined },
  { label: "Market intelligence", icon: Activity },
  { label: "Investment thesis", icon: BookOpen },
];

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
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/[0.07] text-[#c5d6ca]">
        <Fingerprint size={21} strokeWidth={1.6} />
      </span>

      {!compact && (
        <span className="min-w-0">
          <span className="block text-[15px] font-semibold tracking-[0.02em] text-[#f3f1ea]">
            VentureLens
          </span>

          <span className="mt-0.5 block whitespace-nowrap text-[9px] tracking-[0.2em] text-[#aebbb3]">
            INVESTMENT INTELLIGENCE
          </span>
        </span>
      )}
    </Link>
  );
}

function NavigationLink({
  item,
  index,
  compact,
  onNavigate,
}: {
  item: (typeof primaryNavigation)[number];
  index: number;
  compact: boolean;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  const active = index === 0;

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
          ? "bg-[#52776b]/25 text-[#e2ece3]"
          : "text-[#b9c2bc] hover:bg-white/[0.06] hover:text-white"
      }`}
    >
      {active && (
        <span className="absolute bottom-2 left-0 top-2 w-[2px] rounded-full bg-[#9bb9a3]" />
      )}

      <Icon size={17} strokeWidth={1.7} className="shrink-0" />

      {!compact && (
        <>
          <span className="truncate text-[12px]">{item.label}</span>

          {active && (
            <span className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-[#a4c4ac]" />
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
      className={`flex min-h-11 cursor-not-allowed items-center rounded-lg text-[#87938c] transition-colors ${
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
          <p className="mb-3 px-3 text-[9px] font-semibold tracking-[0.2em] text-[#a1ada6]">
            WORKSPACE
          </p>
        )}

        <nav aria-label="Workspace navigation" className="space-y-1">
          {primaryNavigation.map((item, index) => (
            <NavigationLink
              key={item.label}
              item={item}
              index={index}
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
              <p className="text-[9px] font-semibold tracking-[0.2em] text-[#a1ada6]">
                INTELLIGENCE
              </p>

              <span className="rounded border border-white/15 px-1.5 py-0.5 text-[8px] tracking-wider text-[#aebbb3]">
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
              <span className="mt-0.5 shrink-0 text-[#c09a62]">
                <Fingerprint size={16} />
              </span>

              <div>
                <p className="text-[11px] font-medium text-[#e7e7df]">
                  Built for conviction.
                </p>

                <p className="mt-1 text-[10px] leading-[1.8] text-[#a5b0a8]">
                  Research grounded in evidence. Decisions guided by
                  people.
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-white/[0.08] px-1 pt-4 text-[9px] tracking-wider text-[#9ba79f]">
              <span>VENTURELENS</span>
              <span>V 0.1</span>
            </div>
          </>
        ) : (
          <div
            className="flex justify-center py-2 text-[#c09a62]"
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
      className={`fixed inset-y-0 left-0 z-30 hidden flex-col overflow-hidden border-r border-white/[0.07] bg-[#171c20] text-[#f3f1ea] transition-[width] duration-300 ease-in-out lg:flex ${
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
        className={`fixed inset-0 z-40 bg-[#101713]/60 backdrop-blur-[2px] transition-opacity duration-300 lg:hidden ${
          open
            ? "pointer-events-auto opacity-100"
            : "pointer-events-none opacity-0"
        }`}
      />

      <aside
        id="mobile-workspace-drawer"
        aria-label="Mobile workspace navigation"
        aria-hidden={!open}
        className={`fixed inset-y-0 left-0 z-50 flex w-[min(88vw,320px)] flex-col border-r border-white/[0.08] bg-[#171c20] text-[#f3f1ea] shadow-2xl transition-transform duration-300 ease-out lg:hidden ${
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
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#c1cbc3] transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#9bb9a3]"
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
  children,
}: {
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
    <div className="min-h-screen bg-[#f3f1ea]">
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
        <header className="sticky top-0 z-20 flex h-[62px] items-center justify-between border-b border-[#deded5] bg-[#faf9f5]/95 px-4 backdrop-blur-md sm:px-6 lg:px-9">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open workspace navigation"
              aria-expanded={mobileOpen}
              aria-controls="mobile-workspace-drawer"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#35443a] transition-colors hover:bg-[#e9e9e0] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#52776b] lg:hidden"
            >
              <Menu size={19} />
            </button>

            {sidebarMode === "hidden" && (
              <button
                type="button"
                onClick={showSidebar}
                aria-label="Show sidebar"
                title="Show sidebar"
                className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#35443a] transition-colors hover:bg-[#e9e9e0] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#52776b] lg:flex"
              >
                <PanelLeftOpen size={18} />
              </button>
            )}

            <div className="flex min-w-0 items-center gap-2 text-[11px] text-[#657169]">
              <span className="hidden sm:inline">Workspace</span>
              <span className="hidden text-[#b5bab3] sm:inline">/</span>
              <span className="truncate font-medium text-[#28322e]">
                Overview
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-3 sm:gap-5">
            <div className="hidden items-center gap-2 text-[10px] tracking-[0.1em] text-[#657169] sm:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-[#52776b]" />
              EVIDENCE-LED RESEARCH

              <ArrowUpRight
                size={13}
                className="ml-1 text-[#87958b]"
              />
            </div>

            <div className="hidden items-center gap-1 border-l border-[#deded5] pl-3 lg:flex">
              {sidebarMode !== "hidden" && (
                <button
                  type="button"
                  onClick={toggleCompactMode}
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
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-[#657169] transition-colors hover:bg-[#e9e9e0] hover:text-[#25302b] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#52776b]"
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
                  onClick={hideSidebar}
                  aria-label="Hide sidebar"
                  title="Hide sidebar"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-[#657169] transition-colors hover:bg-[#e9e9e0] hover:text-[#25302b] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#52776b]"
                >
                  <X size={17} />
                </button>
              )}
            </div>
          </div>
        </header>

        <main>{children}</main>
      </div>
    </div>
  );
}
