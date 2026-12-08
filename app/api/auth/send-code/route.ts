import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  MAX_ATTEMPTS_PER_CODE,
  MAX_CODE_SENDS,
  OTP_COOKIE_NAME,
  OTP_TTL_MS,
  OtpChallenge,
  generateSixDigitCode,
  getServerSupabaseKeys,
  hasCustomEmailProvider,
  hashOtpCode,
  isValidEmail,
  normalizeEmail,
  sendOtpEmail,
  signPayload,
  verifySignedPayload,
} from "@/lib/otp-auth";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as { email?: string };
    const email = normalizeEmail(body.email ?? "");

    if (!isValidEmail(email)) {
      return NextResponse.json(
        {
          ok: false,
          status: "invalid_email",
          message: "Введите корректный адрес электронной почты.",
        },
        { status: 400 }
      );
    }

    const cookieStore = await cookies();
    const prevRaw = cookieStore.get(OTP_COOKIE_NAME)?.value;
    const prev = verifySignedPayload<OtpChallenge>(prevRaw);
    const now = Date.now();

    let nextSendsUsed = 1;

    if (prev && prev.email === email) {
      if (prev.lockedUntil && now < prev.lockedUntil) {
        const retryAfterSec = Math.ceil((prev.lockedUntil - now) / 1000);
        return NextResponse.json(
          {
            ok: false,
            status: "locked",
            attemptsLeft: 0,
            sendsUsed: prev.sendsUsed,
            maxSends: MAX_CODE_SENDS,
            retryAfterSec,
            message: `Исчерпаны все ${MAX_CODE_SENDS} отправок кода. Попробуйте через ${Math.ceil(retryAfterSec / 60)} мин.`,
          },
          { status: 429 }
        );
      }

      if (!prev.lockedUntil || now >= prev.lockedUntil) {
        if (prev.sendsUsed >= MAX_CODE_SENDS && now < prev.expiresAt) {
          return NextResponse.json(
            {
              ok: false,
              status: "locked",
              attemptsLeft: 0,
              sendsUsed: MAX_CODE_SENDS,
              maxSends: MAX_CODE_SENDS,
              message: `Достигнут лимит в ${MAX_CODE_SENDS} отправок кода. Подождите 15 минут.`,
            },
            { status: 429 }
          );
        }
        nextSendsUsed =
          prev.sendsUsed >= MAX_CODE_SENDS ? 1 : prev.sendsUsed + 1;
      }
    }

    const customMail = hasCustomEmailProvider();
    const sbKeys = getServerSupabaseKeys();

    let challenge: OtpChallenge;
    let deliveryProvider: string;

    if (customMail) {
      const code = generateSixDigitCode();
      const delivery = await sendOtpEmail({
        email,
        code,
        sendsUsed: nextSendsUsed,
        maxSends: MAX_CODE_SENDS,
      });
      deliveryProvider = delivery.provider;
      challenge = {
        email,
        provider: "smtp",
        codeHash: hashOtpCode(email, code),
        attemptsLeft: MAX_ATTEMPTS_PER_CODE,
        sendsUsed: nextSendsUsed,
        maxSends: MAX_CODE_SENDS,
        expiresAt: now + OTP_TTL_MS,
        lockedUntil: null,
      };
    } else if (sbKeys) {
      const sb = createClient(sbKeys.url, sbKeys.key, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { error } = await sb.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: true },
      });

      if (error) {
        return NextResponse.json(
          {
            ok: false,
            status: "supabase_error",
            message: `Supabase Auth: ${error.message}`,
          },
          { status: 400 }
        );
      }

      deliveryProvider = "supabase";
      challenge = {
        email,
        provider: "supabase",
        codeHash: "",
        attemptsLeft: MAX_ATTEMPTS_PER_CODE,
        sendsUsed: nextSendsUsed,
        maxSends: MAX_CODE_SENDS,
        expiresAt: now + OTP_TTL_MS,
        lockedUntil: null,
      };
    } else {
      return NextResponse.json(
        {
          ok: false,
          status: "not_configured",
          message:
            "Не настроена отправка почты: подключите Supabase (NEXT_PUBLIC_SUPABASE_URL и NEXT_PUBLIC_SUPABASE_ANON_KEY) или задайте GMAIL_USER и GMAIL_APP_PASSWORD.",
        },
        { status: 500 }
      );
    }

    const res = NextResponse.json({
      ok: true,
      status: "sent",
      email,
      attemptsLeft: challenge.attemptsLeft,
      sendsUsed: challenge.sendsUsed,
      maxSends: challenge.maxSends,
      provider: deliveryProvider,
      message: `6-значный код отправлен на ${email}. Проверьте «Входящие» и «Спам». У вас ${MAX_ATTEMPTS_PER_CODE} попытки.`,
    });

    res.cookies.set(OTP_COOKIE_NAME, signPayload(challenge), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 30,
    });

    return res;
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : "Не удалось отправить письмо с кодом.";
    return NextResponse.json(
      { ok: false, status: "error", message: msg },
      { status: 500 }
    );
  }
}
