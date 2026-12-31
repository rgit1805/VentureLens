import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const COOKIE_NAME = "venturelens_session";

/**
 * Optimistic edge guard.
 *
 * This only confirms that a session cookie is present. It performs no
 * network calls and makes no authoritative claims about the session.
 * The authoritative verification happens in the workspace layout via
 * the data access layer.
 */
export function proxy(request: NextRequest) {
  // Server Actions must be allowed through to the action pipeline even
  // when the session cookie is missing or expired. Answering an action
  // POST with a redirect replaces the Server Action response with an
  // HTML/JSON body, which the Next.js client action reducer rejects with
  // a generic "unexpected response" error. Authentication for actions is
  // therefore delegated to the data access layer, which redirects to
  // /login through the proper action-redirect channel.
  if (request.method === "POST" && request.headers.has("next-action")) {
    return NextResponse.next();
  }

  const token = request.cookies.get(COOKIE_NAME)?.value;

  if (!token) {
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/workspace/:path*"],
};
