
import { NextRequest, NextResponse } from "next/server";

const BACKEND_API_URL = process.env.BACKEND_API_URL;

type LoginResponse = {
  access_token: string;
  token_type: string;
  expires_in: number;
};

function isValidExpiresIn(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

export async function POST(request: NextRequest) {
  if (!BACKEND_API_URL) {
    return NextResponse.json(
      { detail: "Backend configuration is missing." },
      { status: 500 }
    );
  }

  try {
    const body: unknown = await request.json();

    const response = await fetch(
      `${BACKEND_API_URL}/api/v1/auth/login`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        cache: "no-store",
      }
    );

    const data: unknown = await response.json();

    if (!response.ok) {
      return NextResponse.json(data, {
        status: response.status,
      });
    }

    const loginData = data as LoginResponse;

    if (
      typeof loginData.access_token !== "string" ||
      !loginData.access_token ||
      typeof loginData.token_type !== "string" ||
      loginData.token_type.toLowerCase() !== "bearer" ||
      !isValidExpiresIn(loginData.expires_in)
    ) {
      return NextResponse.json(
        { detail: "Invalid authentication response." },
        { status: 502 }
      );
    }

    const result = NextResponse.json({
      authenticated: true,
    });

    result.cookies.set("venturelens_session", loginData.access_token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: loginData.expires_in,
    });

    return result;
  } catch {
    return NextResponse.json(
      { detail: "Unable to reach the authentication service." },
      { status: 502 }
    );
  }
}
