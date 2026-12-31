
import "server-only";

import { cookies } from "next/headers";

const BACKEND_API_URL = process.env.BACKEND_API_URL;

/** Name of the httpOnly cookie holding the backend session token. */
export const SESSION_COOKIE_NAME = "venturelens_session";

export type AuthenticatedUser = {
  id: string;
  email: string;
  full_name: string | null;
  is_active: boolean;
};

/**
 * Read the backend session token from the request cookies.
 *
 * Returns `null` when no session cookie is present. The token is only ever
 * read on the server; it is never exposed to client components.
 */
export async function getSessionToken(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
}

export async function getCurrentUser(): Promise<AuthenticatedUser | null> {
  const token = await getSessionToken();

  if (!token) {
    return null;
  }

  if (!BACKEND_API_URL) {
    throw new Error("Backend configuration is missing.");
  }

  const response = await fetch(
    `${BACKEND_API_URL}/api/v1/auth/me`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    }
  );

  if (response.status === 401 || response.status === 403) {
    return null;
  }

  if (!response.ok) {
    throw new Error("Unable to verify the authentication session.");
  }

  return (await response.json()) as AuthenticatedUser;
}
