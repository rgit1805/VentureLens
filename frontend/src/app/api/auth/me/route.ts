
import { NextRequest, NextResponse } from "next/server";

const BACKEND_API_URL = process.env.BACKEND_API_URL;
const COOKIE_NAME = "venturelens_session";

export async function GET(request: NextRequest) {
  if (!BACKEND_API_URL) {
    return NextResponse.json(
      { detail: "Backend configuration is missing." },
      { status: 500 }
    );
  }

  const token = request.cookies.get(COOKIE_NAME)?.value;

  if (!token) {
    return NextResponse.json(
      { detail: "Not authenticated." },
      { status: 401 }
    );
  }

  try {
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

    const data: unknown = await response.json();

    if (response.status === 401 || response.status === 403) {
      const result = NextResponse.json(
        { detail: "Session expired. Please sign in again." },
        { status: 401 }
      );

      result.cookies.delete(COOKIE_NAME);
      return result;
    }

    return NextResponse.json(data, {
      status: response.status,
    });
  } catch {
    return NextResponse.json(
      { detail: "Unable to reach the authentication service." },
      { status: 502 }
    );
  }
}
