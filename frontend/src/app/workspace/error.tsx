"use client";

import { useEffect } from "react";
import Link from "next/link";

import {
  PageShell,
  primaryButtonClassName,
  secondaryButtonClassName,
} from "@/components/workspace/ui";

/* ------------------------------------------------------------------ *
 * Route-level error boundary for the workspace.
 * `error` arrives as `unknown`: Server Component failures are forwarded
 * with a generic message plus a digest, while Client Component failures
 * are forwarded as-is.
 * ------------------------------------------------------------------ */

function readDetail(error: unknown): { message?: string; digest?: string } {
  let message: string | undefined;
  let digest: string | undefined;

  if (error instanceof Error && error.message) {
    message = error.message;
  }

  if (typeof error === "object" && error !== null && "digest" in error) {
    const value = (error as { digest?: unknown }).digest;

    if (typeof value === "string" && value) {
      digest = value;
    }
  }

  return { message, digest };
}

export default function WorkspaceError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const { message, digest } = readDetail(error);

  return (
    <PageShell>
      <div
        role="alert"
        className="rounded-xl border border-[#C65D5D]/35 bg-[#FFFFFF] px-6 py-10 shadow-[0_1px_2px_rgba(16,17,19,0.04),0_10px_28px_-16px_rgba(16,17,19,0.16)] sm:px-8"
      >
        <p className="type-overline text-[#A04444]">RUNTIME ERROR</p>

        <h1 className="mt-3 font-editorial text-[clamp(1.5rem,2.6vw,2rem)] leading-tight tracking-[-0.03em] text-[#101113]">
          This view failed to load
        </h1>

        <p className="mt-3 max-w-[560px] type-body-sm text-[#6C747B]">
          The workspace could not finish rendering this screen. Retrying re-runs
          the request; if the problem persists, the research service may be
          unavailable.
        </p>

        {message && (
          <p className="mt-4 max-w-[560px] rounded-lg border border-[#E5E3DE] bg-[#EAEAE4] px-4 py-3 font-mono text-[12px] leading-[1.7] text-[#24272C]">
            {message}
          </p>
        )}

        {digest && (
          <p className="mt-4 type-caption text-[#8D969F]">
            Reference <span className="font-mono">{digest}</span>
          </p>
        )}

        <div className="mt-7 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => retry()}
            className={primaryButtonClassName}
          >
            Try again
          </button>

          <Link href="/workspace" className={secondaryButtonClassName}>
            Back to overview
          </Link>
        </div>
      </div>
    </PageShell>
  );
}
