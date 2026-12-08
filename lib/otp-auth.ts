import crypto from "crypto";
import nodemailer from "nodemailer";

export const OTP_COOKIE_NAME = "lumina_otp_challenge";
export const SESSION_COOKIE_NAME = "lumina_auth_session";

export const MAX_ATTEMPTS_PER_CODE = 3;
export const MAX_CODE_SENDS = 5;
export const OTP_TTL_MS = 10 * 60 * 1000; // 10 минут на ввод кода
export const LOCKOUT_MS = 15 * 60 * 1000; // 15 минут паузы после 5 неудачных отправок
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 дней

export interface OtpChallenge {
  email: string;
  provider: "smtp" | "supabase";
  codeHash: string;
  attemptsLeft: number;
  sendsUsed: number;
  maxSends: number;
  expiresAt: number;
  lockedUntil: number | null;
}

export interface AuthSession {
  email: string;
  verifiedAt: number;
  exp: number;
}

function getAuthSecret(): string {
  return (
    process.env.AUTH_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "lumina-quiz-secret-key"
  );
}

export function hasCustomEmailProvider(): boolean {
  const hasGmail = Boolean(
    process.env.GMAIL_USER?.trim() && process.env.GMAIL_APP_PASSWORD?.trim()
  );
  const hasSmtp = Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS
  );
  const hasResend = Boolean(process.env.RESEND_API_KEY?.trim());
  return hasGmail || hasSmtp || hasResend;
}

export function getServerSupabaseKeys(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY
  )?.trim();
  if (!url || !key) return null;
  return { url, key };
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export function generateSixDigitCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashOtpCode(email: string, code: string): string {
  return crypto
    .createHmac("sha256", getAuthSecret())
    .update(`otp:${normalizeEmail(email)}:${code.trim()}`)
    .digest("hex");
}

export function verifyOtpHash(email: string, code: string, expectedHash: string): boolean {
  const actual = hashOtpCode(email, code);
  const aBuf = Buffer.from(actual, "hex");
  const bBuf = Buffer.from(expectedHash, "hex");
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

export function signPayload<T>(payload: T): string {
  const json = JSON.stringify(payload);
  const data = Buffer.from(json, "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(data)
    .digest("base64url");
  return `${data}.${sig}`;
}

export function verifySignedPayload<T>(token: string | undefined): T | null {
  if (!token || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(data)
    .digest("base64url");

  const aBuf = Buffer.from(sig, "utf8");
  const bBuf = Buffer.from(expectedSig, "utf8");
  if (aBuf.length !== bBuf.length || !crypto.timingSafeEqual(aBuf, bBuf)) {
    return null;
  }

  try {
    const json = Buffer.from(data, "base64url").toString("utf8");
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

export function getVerifiedSessionEmail(token: string | undefined): string | null {
  const session = verifySignedPayload<AuthSession>(token);
  if (!session || session.exp < Date.now()) {
    return null;
  }
  return session.email;
}

function buildOtpEmailContent(params: {
  code: string;
  sendsUsed: number;
  maxSends: number;
}) {
  const subject = `Код подтверждения LUMINA QUIZ: ${params.code}`;
  const text = `Ваш 6-значный код для входа в LUMINA QUIZ: ${params.code}\n\nКод действует 10 минут. У вас ${MAX_ATTEMPTS_PER_CODE} попытки ввода (отправка ${params.sendsUsed} из ${params.maxSends}).`;
  const html = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 480px; margin: 0 auto; background: #140f2d; color: #ffffff; border-radius: 20px; padding: 28px; border: 1px solid #4c1d95;">
      <div style="font-size: 12px; font-weight: 700; letter-spacing: 2px; color: #a3e635; text-transform: uppercase;">
        LUMINA QUIZ • Подтверждение почты
      </div>
      <h1 style="margin: 10px 0 8px; font-size: 22px; color: #ffffff;">
        Ваш 6-значный код входа
      </h1>
      <p style="margin: 0 0 20px; font-size: 14px; color: #ddd6fe; line-height: 1.5;">
        Введите эти 6 цифр на сайте. На текущий код даётся <strong>${MAX_ATTEMPTS_PER_CODE} попытки</strong> (отправка ${params.sendsUsed} из ${params.maxSends}).
      </p>
      <div style="background: #1f1747; border: 2px solid #8b5cf6; border-radius: 16px; padding: 18px; text-align: center; font-size: 36px; font-weight: 800; letter-spacing: 10px; color: #bef264;">
        ${params.code}
      </div>
      <p style="margin: 18px 0 0; font-size: 12px; color: #a78bfa;">
        Код действителен 10 минут. Если вы не запрашивали вход, просто проигнорируйте письмо.
      </p>
    </div>
  `;
  return { subject, text, html };
}

export async function sendOtpEmail(params: {
  email: string;
  code: string;
  sendsUsed: number;
  maxSends: number;
}): Promise<{ provider: "gmail" | "smtp" | "resend" }> {
  const { subject, text, html } = buildOtpEmailContent(params);

  // 1. Gmail SMTP (через Пароль приложения Google)
  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "");

  if (gmailUser && gmailPass) {
    const transporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      auth: {
        user: gmailUser,
        pass: gmailPass,
      },
    });

    const info = await transporter.sendMail({
      from: `"LUMINA QUIZ" <${gmailUser}>`,
      to: params.email,
      subject,
      text,
      html,
    });

    if (Array.isArray(info.rejected) && info.rejected.length > 0) {
      throw new Error(`Почтовый сервер отклонил адрес: ${params.email}`);
    }

    return { provider: "gmail" };
  }

  // 2. Произвольный SMTP (если задан SMTP_HOST)
  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpPort = Number(process.env.SMTP_PORT || "465");
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS;

  if (smtpHost && smtpUser && smtpPass) {
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
    });

    await transporter.sendMail({
      from: process.env.EMAIL_FROM || `"LUMINA QUIZ" <${smtpUser}>`,
      to: params.email,
      subject,
      text,
      html,
    });

    return { provider: "smtp" };
  }

  // 3. Resend HTTPS API (если задан RESEND_API_KEY)
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || "LUMINA QUIZ <onboarding@resend.dev>",
        to: [params.email],
        subject,
        text,
        html,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(
        `Ошибка отправки через Resend (${res.status}): ${errText || "проверьте RESEND_API_KEY и EMAIL_FROM"}`
      );
    }

    return { provider: "resend" };
  }

  throw new Error(
    "Отправка писем не настроена: добавьте GMAIL_USER и GMAIL_APP_PASSWORD (или RESEND_API_KEY) в .env.local и Environment Variables на Vercel."
  );
}
