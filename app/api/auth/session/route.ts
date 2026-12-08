import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  AuthSession,
  SESSION_COOKIE_NAME,
  verifySignedPayload,
} from "@/lib/otp-auth";

export async function GET() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = verifySignedPayload<AuthSession>(token);

  if (!session || session.exp < Date.now()) {
    return NextResponse.json({
      authenticated: false,
      email: null,
    });
  }

  return NextResponse.json({
    authenticated: true,
    email: session.email,
  });
}
