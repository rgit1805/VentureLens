"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft } from "lucide-react";

const PREV_ROUTE_STORAGE_KEY = "vl:workspace:nav-prev:v1";

type BackTarget = {
  href: string;
  label: string;
};

type StoredNavState = {
  currentPath: string;
  previousPath: string | null;
};

function labelForPath(pathname: string): string {
  const clean = pathname.split("?")[0] || "/workspace";

  if (clean === "/workspace") return "Overview";
  if (clean === "/workspace/startups") return "Startup Portfolio";
  if (clean === "/workspace/assistant") return "Ask Anything";
  if (clean === "/workspace/profile") return "Profile";

  const startupMatch = clean.match(/^\/workspace\/startups\/([^/]+)(?:\/(.*))?$/);
  if (startupMatch) {
    const rest = startupMatch[2] ?? "";
    if (!rest) return "Company Overview";
    if (rest === "documents") return "Documents";
    if (rest.startsWith("documents/")) return "Document";
    if (rest === "research") return "Research Assistant";
    if (rest === "financials") return "Financials";
    if (rest === "market") return "Market & Competition";
    if (rest === "risks") return "Risk Assessment";
    if (rest === "reports") return "Reports";
    return "Company Overview";
  }

  return "Overview";
}

function getFallbackTarget(pathname: string): BackTarget | null {
  if (pathname === "/workspace") {
    return null;
  }

  if (
    pathname === "/workspace/startups" ||
    pathname === "/workspace/assistant" ||
    pathname === "/workspace/profile"
  ) {
    return { href: "/workspace", label: "Overview" };
  }

  const startupSubMatch = pathname.match(
    /^\/workspace\/startups\/([^/]+)\/(.+)$/
  );
  if (startupSubMatch) {
    const startupId = startupSubMatch[1];
    const rest = startupSubMatch[2];

    if (rest.startsWith("documents/")) {
      return {
        href: `/workspace/startups/${startupId}/documents`,
        label: "Documents",
      };
    }

    return {
      href: `/workspace/startups/${startupId}`,
      label: "Company Overview",
    };
  }

  if (/^\/workspace\/startups\/[^/]+$/.test(pathname)) {
    return { href: "/workspace/startups", label: "Startup Portfolio" };
  }

  return { href: "/workspace", label: "Overview" };
}

function isValidWorkspacePath(path: string | null): path is string {
  if (!path) return false;
  return path.startsWith("/workspace") && !path.startsWith("//");
}

function readStoredNavState(): StoredNavState | null {
  try {
    const raw = window.sessionStorage.getItem(PREV_ROUTE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredNavState>;
    if (typeof parsed.currentPath !== "string") return null;
    return {
      currentPath: parsed.currentPath,
      previousPath:
        typeof parsed.previousPath === "string" ? parsed.previousPath : null,
    };
  } catch {
    return null;
  }
}

function writeStoredNavState(state: StoredNavState): void {
  try {
    window.sessionStorage.setItem(
      PREV_ROUTE_STORAGE_KEY,
      JSON.stringify(state)
    );
  } catch {
    // sessionStorage unavailable (e.g. restricted privacy mode).
  }
}

function isContextualOverrideAllowed(
  currentPath: string,
  previousPath: string
): boolean {
  if (previousPath === currentPath) return false;

  // On a document detail page, preserve return to Research Assistant if user
  // clicked a citation link from there.
  if (/^\/workspace\/startups\/[^/]+\/documents\/[^/]+$/.test(currentPath)) {
    return /^\/workspace\/startups\/[^/]+\/research(?:\?|$)/.test(previousPath);
  }

  // On Startup Detail, respect navigation from Overview or Startup Portfolio.
  if (/^\/workspace\/startups\/[^/]+$/.test(currentPath)) {
    return previousPath === "/workspace" || previousPath === "/workspace/startups";
  }

  // On Documents or Research Assistant, respect return to Overview, Portfolio,
  // or the same startup's overview.
  const subMatch = currentPath.match(
    /^\/workspace\/startups\/([^/]+)\/(documents|research|financials|market|risks|reports)$/
  );
  if (subMatch) {
    const startupId = subMatch[1];
    return (
      previousPath === "/workspace" ||
      previousPath === "/workspace/startups" ||
      previousPath === `/workspace/startups/${startupId}`
    );
  }

  return false;
}

export function WorkspaceBackNav() {
  const pathname = usePathname();
  const [previousPath, setPreviousPath] = useState<string | null>(null);

  useEffect(() => {
    const stored = readStoredNavState();
    let nextPrevious: string | null = null;

    if (stored && stored.currentPath !== pathname) {
      if (isValidWorkspacePath(stored.currentPath)) {
        nextPrevious = stored.currentPath;
      }
      writeStoredNavState({
        currentPath: pathname,
        previousPath: nextPrevious,
      });
    } else if (stored && stored.currentPath === pathname) {
      nextPrevious = isValidWorkspacePath(stored.previousPath)
        ? stored.previousPath
        : null;
    } else {
      writeStoredNavState({
        currentPath: pathname,
        previousPath: null,
      });
    }

    // Store resolved previous path for contextual back labeling after navigation.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPreviousPath(nextPrevious);
  }, [pathname]);

  const fallback = getFallbackTarget(pathname);
  if (!fallback) {
    return null;
  }

  const target: BackTarget =
    previousPath && isContextualOverrideAllowed(pathname, previousPath)
      ? {
          href: previousPath,
          label: labelForPath(previousPath),
        }
      : fallback;

  return (
    <div className="px-4 pt-3 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1360px]">
        <Link
          href={target.href}
          className="inline-flex items-center gap-1.5 rounded-md py-1 text-[12px] font-medium text-[#6C747B] transition-colors hover:text-[#111315] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9A477]"
        >
          <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
          <span>Back to {target.label}</span>
        </Link>
      </div>
    </div>
  );
}
