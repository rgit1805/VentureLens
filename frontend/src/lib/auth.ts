
import "server-only";

import { cookies } from "next/headers";

const BACKEND_API_URL = process.env.BACKEND_API_URL;
const COOKIE_NAME = "venturelens_session";

export type AuthenticatedUser = {
  id: string;
  email: string;
  full_name: string | null;
  is_active: boolean;
};

export async function getCurrentUser(): Promise<AuthenticatedUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;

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
