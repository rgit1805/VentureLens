"use client";

import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";

const DEFAULT_INTERVAL_MS = 4000;
const DEFAULT_MAX_ATTEMPTS = 150;

export function DocumentStatusPoller({
  active,
  intervalMs = DEFAULT_INTERVAL_MS,
  maxAttempts = DEFAULT_MAX_ATTEMPTS,
}: {
  active: boolean;
  intervalMs?: number;
  maxAttempts?: number;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const attemptsRef = useRef(0);
  const inFlightRef = useRef(false);

  // Release the synchronous in-flight guard once the transition settles.
  useEffect(() => {
    if (!isPending) {
      inFlightRef.current = false;
    }
  }, [isPending]);

  useEffect(() => {
    if (!active) {
      attemptsRef.current = 0;
      inFlightRef.current = false;
      return;
    }

    let timer: number | undefined;

    function stopTimer() {
      if (timer !== undefined) {
        window.clearInterval(timer);
        timer = undefined;
      }
    }

    function refreshOnce() {
      if (attemptsRef.current >= maxAttempts) {
        stopTimer();
        return;
      }

      if (inFlightRef.current) {
        return;
      }

      // Set synchronously before startTransition so back-to-back callbacks
      // (e.g. interval + visibilitychange) cannot overlap before re-render.
      inFlightRef.current = true;
      attemptsRef.current += 1;

      startTransition(() => {
        router.refresh();
      });

      if (attemptsRef.current >= maxAttempts) {
        stopTimer();
      }
    }

    function startTimer() {
      if (timer !== undefined || attemptsRef.current >= maxAttempts) {
        return;
      }

      timer = window.setInterval(() => {
        if (document.visibilityState !== "visible") {
          return;
        }

        refreshOnce();
      }, intervalMs);
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        refreshOnce();
        startTimer();
      } else {
        stopTimer();
      }
    }

    if (document.visibilityState === "visible") {
      startTimer();
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      stopTimer();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [active, intervalMs, maxAttempts, router]);

  return null;
}
