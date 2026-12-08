import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  AuthSession,
  LOCKOUT_MS,
  MAX_ATTEMPTS_PER_CODE,
  MAX_CODE_SENDS,
  OTP_COOKIE_NAME,
  OTP_TTL_MS,
  OtpChallenge,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  generateSixDigitCode,
  getServerSupabaseKeys,
  hashOtpCode,
  normalizeEmail,
  sendOtpEmail,
  signPayload,
  verifyOtpHash,
  verifySignedPayload,
} from "@/lib/otp-auth";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      email?: string;
      code?: string;
    };
    const email = normalizeEmail(body.email ?? "");
    const code = (body.code ?? "").replace(/\D/g, "");

    if (code.length !== 6) {
      return NextResponse.json(
        {
          ok: false,
          status: "invalid_format",
          message: "Введите ровно 6 цифр кода из письма.",
        },
        { status: 400 }
      );
    }

    const cookieStore = await cookies();
    const challengeRaw = cookieStore.get(OTP_COOKIE_NAME)?.value;
    const challenge = verifySignedPayload<OtpChallenge>(challengeRaw);
    const now = Date.now();

    if (!challenge || challenge.email !== email) {
      return NextResponse.json(
        {
          ok: false,
          status: "no_challenge",
          message: "Сначала запросите 6-значный код на вашу почту.",
        },
        { status: 400 }
      );
    }

    if (challenge.lockedUntil && now < challenge.lockedUntil) {
      const retryAfterSec = Math.ceil((challenge.lockedUntil - now) / 1000);
      return NextResponse.json(
        {
          ok: false,
          status: "locked",
          attemptsLeft: 0,
          sendsUsed: challenge.sendsUsed,
          maxSends: challenge.maxSends,
          retryAfterSec,
          message: `Исчерпаны все ${challenge.maxSends} отправок. Повторите через ${Math.ceil(retryAfterSec / 60)} мин.`,
        },
        { status: 429 }
      );
    }

    if (now > challenge.expiresAt) {
      return NextResponse.json(
        {
          ok: false,
          status: "expired",
          attemptsLeft: 0,
          sendsUsed: challenge.sendsUsed,
          maxSends: challenge.maxSends,
          message: "Срок действия кода истёк. Нажмите «Отправить новый код».",
        },
        { status: 400 }
      );
    }

    let matched = false;
    let supabaseSessionTokens: {
      access_token: string;
      refresh_token: string;
    } | null = null;

    if (challenge.provider === "supabase") {
      const sbKeys = getServerSupabaseKeys();
      if (!sbKeys) {
        return NextResponse.json(
          {
            ok: false,
            status: "error",
            message: "Supabase не настроен на сервере.",
          },
          { status: 500 }
        );
      }

      const sb = createClient(sbKeys.url, sbKeys.key, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const { data, error } = await sb.auth.verifyOtp({
        email,
        token: code,
        type: "email",
      });

      if (!error && data.session) {
        matched = true;
        supabaseSessionTokens = {
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
        };
      }
    } else {
      matched = verifyOtpHash(email, code, challenge.codeHash);
    }

    if (matched) {
      const session: AuthSession = {
        email,
        verifiedAt: now,
        exp: now + SESSION_TTL_MS,
      };

      const res = NextResponse.json({
        ok: true,
        status: "verified",
        email,
        supabaseSession: supabaseSessionTokens,
        message: "Почта подтверждена! Переходим в квиз-шоу...",
      });

      res.cookies.delete(OTP_COOKIE_NAME);
      res.cookies.set(SESSION_COOKIE_NAME, signPayload(session), {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: Math.floor(SESSION_TTL_MS / 1000),
      });
      return res;
    }

    // Неверный код -> проверяем оставшиеся попытки (из 3)
    const remainingAttempts = challenge.attemptsLeft - 1;

    if (remainingAttempts > 0) {
      const updated: OtpChallenge = {
        ...challenge,
        attemptsLeft: remainingAttempts,
      };

      const res = NextResponse.json(
        {
          ok: false,
          status: "wrong_code",
          attemptsLeft: remainingAttempts,
          sendsUsed: challenge.sendsUsed,
          maxSends: challenge.maxSends,
          message: `Неверный код. Осталось попыток для этого кода: ${remainingAttempts} из ${MAX_ATTEMPTS_PER_CODE}.`,
        },
        { status: 401 }
      );

      res.cookies.set(OTP_COOKIE_NAME, signPayload(updated), {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 30,
      });

      return res;
    }

    // Провалены все 3 попытки -> отправляем новый код (до 5 раз!)
    if (challenge.sendsUsed < MAX_CODE_SENDS) {
      const nextSendsUsed = challenge.sendsUsed + 1;
      let nextChallenge: OtpChallenge;
      let deliveryProvider: string;

      if (challenge.provider === "supabase") {
        const sbKeys = getServerSupabaseKeys();
        if (!sbKeys) {
          throw new Error("Supabase не настроен на сервере.");
        }
        const sb = createClient(sbKeys.url, sbKeys.key, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { error } = await sb.auth.signInWithOtp({
          email,
          options: { shouldCreateUser: true },
        });
        if (error) {
          throw new Error(`Supabase Auth: ${error.message}`);
        }
        deliveryProvider = "supabase";
        nextChallenge = {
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
        const newCode = generateSixDigitCode();
        const delivery = await sendOtpEmail({
          email,
          code: newCode,
          sendsUsed: nextSendsUsed,
          maxSends: MAX_CODE_SENDS,
        });
        deliveryProvider = delivery.provider;
        nextChallenge = {
          email,
          provider: "smtp",
          codeHash: hashOtpCode(email, newCode),
          attemptsLeft: MAX_ATTEMPTS_PER_CODE,
          sendsUsed: nextSendsUsed,
          maxSends: MAX_CODE_SENDS,
          expiresAt: now + OTP_TTL_MS,
          lockedUntil: null,
        };
      }

      const res = NextResponse.json(
        {
          ok: false,
          status: "code_resent",
          attemptsLeft: MAX_ATTEMPTS_PER_CODE,
          sendsUsed: nextSendsUsed,
          maxSends: MAX_CODE_SENDS,
          provider: deliveryProvider,
          message: `Все 3 попытки исчерпаны! На ${email} отправлен новый 6-значный код (отправка ${nextSendsUsed} из ${MAX_CODE_SENDS}).`,
        },
        { status: 401 }
      );

      res.cookies.set(OTP_COOKIE_NAME, signPayload(nextChallenge), {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 30,
      });

      return res;
    }

    // Все 5 отправок × 3 попытки исчерпаны -> блокировка на 15 минут
    const lockedChallenge: OtpChallenge = {
      ...challenge,
      attemptsLeft: 0,
      lockedUntil: now + LOCKOUT_MS,
    };

    const res = NextResponse.json(
      {
        ok: false,
        status: "locked",
        attemptsLeft: 0,
        sendsUsed: MAX_CODE_SENDS,
        maxSends: MAX_CODE_SENDS,
        retryAfterSec: Math.floor(LOCKOUT_MS / 1000),
        message: `Вы использовали все ${MAX_CODE_SENDS} отправок кода (по 3 попытки). Попробуйте снова через 15 минут.`,
      },
      { status: 429 }
    );

    res.cookies.set(OTP_COOKIE_NAME, signPayload(lockedChallenge), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 30,
    });

    return res;
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Ошибка при проверке кода.";
    return NextResponse.json(
      { ok: false, status: "error", message: msg },
      { status: 500 }
    );
  }
}
