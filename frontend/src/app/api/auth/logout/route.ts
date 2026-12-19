
import { NextResponse } from "next/server";

const COOKIE_NAME = "venturelens_session";

export async function POST() {
  const response = NextResponse.json({
    authenticated: false,
    message: "Successfully signed out.",
  });

  response.cookies.set(COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });

  return response;
}
