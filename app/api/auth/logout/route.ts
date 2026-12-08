import { NextResponse } from "next/server";
import { OTP_COOKIE_NAME, SESSION_COOKIE_NAME } from "@/lib/otp-auth";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE_NAME);
  res.cookies.delete(OTP_COOKIE_NAME);
  return res;
}
