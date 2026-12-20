import type { Metadata } from "next";
import Link from "next/link";

/* ------------------------------------------------------------------ *
 * Root 404 for unmatched URLs.
 * This file ships with every route, so it stays a Server Component with
 * a single <Link> and no shared workspace imports.
 * ------------------------------------------------------------------ */

export const metadata: Metadata = {
  title: "Page not found",
};

export default function NotFound() {
  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-[#F3F2EE] px-6 py-16">
      <div className="w-full max-w-[520px] text-center">
        <p className="type-overline text-[#8D969F]">ERROR 404</p>

        <h1 className="mt-4 font-editorial text-[clamp(1.75rem,3.4vw,2.5rem)] leading-tight tracking-[-0.03em] text-[#101113]">
          This page is out of focus
        </h1>

        <p className="mt-4 type-body-sm text-[#6C747B]">
          The address you requested does not exist. It may have been moved, or
          the link may be incomplete.
        </p>

        <div className="mt-8 flex items-center justify-center">
          <Link
            href="/"
            className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-[#101113] px-4 text-[12px] font-medium text-[#F3F2EE] transition-colors hover:bg-[#24272C] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#101113]"
          >
            Return home
          </Link>
        </div>
      </div>
    </main>
  );
}
