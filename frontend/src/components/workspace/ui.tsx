import type { ReactNode } from "react";

/* ------------------------------------------------------------------ *
 * Presentational primitives shared across the workspace.
 * Intentionally free of server-only imports so they can be used from
 * both server and client components.
 * ------------------------------------------------------------------ */

export const inputClassName =
  "w-full rounded-lg border border-[#E5E3DE] bg-white px-3 py-2 text-[13px] text-[#101113] placeholder:text-[#8D969F] transition-colors focus:border-[#101113] focus:outline-none focus:ring-2 focus:ring-[#101113]/10";

export const labelClassName =
  "mb-1.5 block text-[11px] font-semibold tracking-[0.06em] text-[#6C747B]";

export const primaryButtonClassName =
  "inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-[#101113] px-4 text-[12px] font-medium text-[#F3F2EE] transition-colors hover:bg-[#24272C] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#101113] disabled:cursor-not-allowed disabled:opacity-60";

export const secondaryButtonClassName =
  "inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-[#E5E3DE] bg-white px-4 text-[12px] font-medium text-[#24272C] transition-colors hover:bg-[#EAEAE4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#24272C] disabled:cursor-not-allowed disabled:opacity-60";

export const dangerButtonClassName =
  "inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-[#C65D5D]/35 bg-white px-4 text-[12px] font-medium text-[#A04444] transition-colors hover:bg-[#C65D5D]/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C65D5D] disabled:cursor-not-allowed disabled:opacity-60";

/* Layout overrides default to the original values, so every existing page
 * renders identically. Pages that need a wider, denser frame (e.g. the
 * two-column Ask Anything workspace) can opt in without touching others. */
export function PageShell({
  children,
  maxWidth = "max-w-[1080px]",
  gap = "gap-9",
  padding = "px-4 py-10 sm:px-6 lg:px-10",
}: {
  children: ReactNode;
  maxWidth?: string;
  gap?: string;
  padding?: string;
}) {
  return (
    <div className={padding}>
      <div className={`mx-auto flex ${maxWidth} flex-col ${gap}`}>
        {children}
      </div>
    </div>
  );
}

export function PageHeader({
  overline,
  title,
  description,
  actions,
  density = "comfortable",
}: {
  overline: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  density?: "comfortable" | "compact";
}) {
  const compact = density === "compact";

  return (
    <header
      className={`flex flex-col ${
        compact ? "gap-3 pb-5" : "gap-5 pb-7"
      } border-b border-[#E5E3DE] sm:flex-row sm:items-end sm:justify-between`}
    >
      <div className="min-w-0">
        <p className="type-overline text-[#6C747B]">{overline}</p>

        <h1
          className={`${
            compact
              ? "mt-2 text-[clamp(1.5rem,2.4vw,2rem)]"
              : "mt-3 text-[clamp(1.75rem,3.2vw,2.5rem)]"
          } font-editorial leading-tight tracking-[-0.03em] text-[#101113]`}
        >
          {title}
        </h1>

        {description && (
          <p
            className={`${
              compact ? "mt-2 max-w-[680px]" : "mt-3 max-w-[620px]"
            } type-body-sm text-[#6C747B]`}
          >
            {description}
          </p>
        )}
      </div>

      {actions && (
        <div className="flex shrink-0 items-center gap-3">{actions}</div>
      )}
    </header>
  );
}

export function Panel({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl border border-[#E5E3DE] bg-white shadow-[0_1px_2px_rgba(16,17,19,0.04),0_10px_28px_-16px_rgba(16,17,19,0.16)] ${className}`}
    >
      {children}
    </div>
  );
}

export function PanelHeading({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 border-b border-[#E5E3DE] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h2 className="text-[13px] font-semibold text-[#101113]">{title}</h2>

        {description && (
          <p className="mt-1 type-caption text-[#6C747B]">{description}</p>
        )}
      </div>

      {action}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-dashed border-[#C4CAD0] bg-[#FFFFFF] px-6 py-14 text-center">
      <p className="text-[13px] font-medium text-[#24272C]">{title}</p>

      {description && (
        <p className="mx-auto mt-2 max-w-[440px] type-body-sm text-[#6C747B]">
          {description}
        </p>
      )}

      {children && <div className="mt-6 flex justify-center">{children}</div>}
    </div>
  );
}

const STATUS_STYLES: Record<
  string,
  { label: string; text: string; border: string; dot: string }
> = {
  pending: {
    label: "Pending",
    text: "text-[#6C747B]",
    border: "border-[#C4CAD0]",
    dot: "bg-[#8D969F]",
  },
  processing: {
    label: "Processing",
    text: "text-[#8A6420]",
    border: "border-[#C28B3C]/40",
    dot: "bg-[#C28B3C]",
  },
  completed: {
    label: "Completed",
    text: "text-[#1F6B54]",
    border: "border-[#258568]/35",
    dot: "bg-[#258568]",
  },
  failed: {
    label: "Failed",
    text: "text-[#A04444]",
    border: "border-[#C65D5D]/35",
    dot: "bg-[#C65D5D]",
  },
};

export function StatusPill({ status }: { status: string }) {
  const style =
    STATUS_STYLES[status] ?? {
      label: status,
      text: "text-[#6C747B]",
      border: "border-[#C4CAD0]",
      dot: "bg-[#8D969F]",
    };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-medium tracking-[0.04em] ${style.border} ${style.text}`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${style.dot}`}
      />
      {style.label}
    </span>
  );
}
