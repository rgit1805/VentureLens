import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";

import { getCurrentUser, type AuthenticatedUser } from "@/lib/auth";

/**
 * Authoritative session verification.
 *
 * Runs on the server and validates the session against the backend.
 * Cached per request so repeated calls within one render do not trigger
 * additional backend requests.
 */
export const verifySession = cache(
  async (): Promise<AuthenticatedUser> => {
    const user = await getCurrentUser();

    if (!user) {
      redirect("/login");
    }

    return user;
  }
);
