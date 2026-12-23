import { PageShell } from "@/components/workspace/ui";

/* ------------------------------------------------------------------ *
 * Suspense fallback for the workspace segment.
 * Mirrors the PageShell grid (header rule + two-column panels) so a
 * navigation shows the incoming structure instead of an empty shell.
 * ------------------------------------------------------------------ */

function SkeletonBlock({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded bg-[#E5E3DE] ${className}`}
    />
  );
}

const ROW_WIDTHS = ["w-full", "w-[92%]", "w-[78%]", "w-[86%]"];

function SkeletonPanel({ rows }: { rows: number }) {
  return (
    <div className="rounded-xl border border-[#E5E3DE] bg-[#FFFFFF] shadow-[0_1px_2px_rgba(16,17,19,0.04),0_10px_28px_-16px_rgba(16,17,19,0.16)]">
      <div className="border-b border-[#E5E3DE] px-5 py-4">
        <SkeletonBlock className="h-3.5 w-32" />
      </div>

      <div className="flex flex-col gap-4 px-5 py-5">
        {Array.from({ length: rows }).map((_, index) => (
          <SkeletonBlock
            key={index}
            className={`h-4 ${ROW_WIDTHS[index % ROW_WIDTHS.length]}`}
          />
        ))}
      </div>
    </div>
  );
}

export default function WorkspaceLoading() {
  return (
    <PageShell>
      <div role="status" aria-busy="true" className="flex flex-col gap-9">
        <span className="sr-only">Loading workspace content</span>

        <header className="flex flex-col gap-5 border-b border-[#E5E3DE] pb-7">
          <SkeletonBlock className="h-3 w-24" />
          <SkeletonBlock className="h-9 w-[min(420px,70%)]" />
          <SkeletonBlock className="h-4 w-[min(560px,88%)]" />
        </header>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] lg:items-start">
          <SkeletonPanel rows={4} />
          <SkeletonPanel rows={3} />
        </div>
      </div>
    </PageShell>
  );
}
