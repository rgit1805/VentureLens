"use client";

import { useEffect } from "react";
import "./globals.css";

/* ------------------------------------------------------------------ *
 * Root-layout failure fallback.
 * Replaces the root layout, so it renders its own document, imports the
 * global stylesheet, and uses inline styles to stay legible even if the
 * stylesheet fails to load.
 * ------------------------------------------------------------------ */

function readDigest(error: unknown): string | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof (error as { digest?: unknown }).digest === "string"
  ) {
    return (error as { digest: string }).digest;
  }

  return undefined;
}

export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest = readDigest(error);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          background: "#101113",
          color: "#F3F2EE",
          fontFamily: "Arial, Helvetica, sans-serif",
        }}
      >
        <main
          style={{
            display: "flex",
            minHeight: "100dvh",
            alignItems: "center",
            justifyContent: "center",
            padding: "24px",
          }}
        >
          <div style={{ width: "100%", maxWidth: "480px" }}>
            <p
              style={{
                margin: 0,
                fontSize: "11px",
                fontWeight: 600,
                letterSpacing: "0.2em",
                textTransform: "uppercase",
                color: "#8D969F",
              }}
            >
              APPLICATION ERROR
            </p>

            <h1
              style={{
                margin: "16px 0 0",
                fontSize: "28px",
                fontWeight: 500,
                lineHeight: 1.2,
                letterSpacing: "-0.02em",
              }}
            >
              VentureLens could not start
            </h1>

            <p
              style={{
                margin: "16px 0 0",
                fontSize: "14px",
                lineHeight: 1.7,
                color: "#C4CAD0",
              }}
            >
              The application shell failed to render. Retrying usually resolves
              this; if it persists, the service may be unavailable.
            </p>

            {digest && (
              <p style={{ margin: "16px 0 0", fontSize: "12px", color: "#8D969F" }}>
                Reference {digest}
              </p>
            )}

            <button
              type="button"
              onClick={() => retry()}
              style={{
                marginTop: "28px",
                height: "36px",
                padding: "0 16px",
                border: "none",
                borderRadius: "8px",
                background: "#F3F2EE",
                color: "#101113",
                fontSize: "12px",
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              Try again
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
