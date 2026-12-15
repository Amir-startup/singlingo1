"use client";

import React, { useEffect, useRef, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";
import { sound } from "@/lib/sound";
import { slimeVoice } from "@/lib/voice";
import { SlimeVideo } from "./SlimeVideo";

interface SupabaseAuthGateProps {
  onAuthenticated: (user: {
    id: string;
    email: string | null;
    name: string | null;
  }) => void;
}

type AuthMode = "login" | "register" | "otp";

function translateSupabaseError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("invalid login credentials")) {
    return "Неверный email или пароль.";
  }
  if (lower.includes("user already registered")) {
    return "Эта почта уже зарегистрирована. Перейдите во вкладку «Вход».";
  }
  if (lower.includes("email not confirmed")) {
    return "Почта ещё не подтверждена. Перейдите по ссылке из письма.";
  }
  if (lower.includes("password should be at least")) {
    return "Пароль должен содержать минимум 6 символов.";
  }
  if (lower.includes("rate limit")) {
    return "Слишком много запросов. Подождите немного и попробуйте снова.";
  }
  return message;
}

export function SupabaseAuthGate({ onAuthenticated }: SupabaseAuthGateProps) {
  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [playerName, setPlayerName] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);

  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [statusTone, setStatusTone] = useState<"info" | "error" | "success">("info");
  const [slimeSpeaking, setSlimeSpeaking] = useState(false);
  const greetedRef = useRef(false);

  const speakGreeting = (force = false) => {
    if (!force && greetedRef.current) return;
    greetedRef.current = true;
    slimeVoice.speak(
      "Привет! Я твой виртуальный помощник! Войди или зарегистрируйся, чтобы начать квиз-шоу.",
      {
        onStart: () => setSlimeSpeaking(true),
        onEnd: () => setSlimeSpeaking(false),
      }
    );
  };

  useEffect(() => {
    // Попытка автоозвучки при входе; если браузер заблокирует без клика — озвучит при первом взаимодействии
    const timer = window.setTimeout(() => {
      speakGreeting(false);
    }, 350);
    return () => {
      window.clearTimeout(timer);
      slimeVoice.stop();
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = getSupabaseClient();
    if (!client) {
      setStatusTone("error");
      setStatusMsg(
        "Supabase не подключён: проверьте NEXT_PUBLIC_SUPABASE_URL и NEXT_PUBLIC_SUPABASE_ANON_KEY в .env."
      );
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return;

    setLoading(true);
    setStatusMsg(null);
    sound.playClick();

    try {
      if (mode === "login") {
        const { data, error } = await client.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error) {
          sound.playWrong();
          setStatusTone("error");
          setStatusMsg(translateSupabaseError(error.message));
          return;
        }
        if (data.user) {
          sound.playVictory();
          onAuthenticated({
            id: data.user.id,
            email: data.user.email ?? cleanEmail,
            name:
              (data.user.user_metadata?.player_name as string | undefined) ??
              null,
          });
        }
      } else if (mode === "register") {
        const { data, error } = await client.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: {
              player_name: playerName.trim() || cleanEmail.split("@")[0],
            },
          },
        });
        if (error) {
          sound.playWrong();
          setStatusTone("error");
          setStatusMsg(translateSupabaseError(error.message));
          return;
        }

        if (data.session && data.user) {
          sound.playVictory();
          onAuthenticated({
            id: data.user.id,
            email: data.user.email ?? cleanEmail,
            name: playerName.trim() || cleanEmail.split("@")[0],
          });
        } else {
          sound.playMascotPop();
          setStatusTone("success");
          setStatusMsg(
            `Аккаунт создан! Мы отправили письмо подтверждения на ${cleanEmail}. Подтвердите почту и войдите.`
          );
          setMode("login");
        }
      } else if (mode === "otp") {
        if (!otpSent) {
          const { error } = await client.auth.signInWithOtp({
            email: cleanEmail,
            options: { shouldCreateUser: true },
          });
          if (error) {
            sound.playWrong();
            setStatusTone("error");
            setStatusMsg(translateSupabaseError(error.message));
            return;
          }
          sound.playMascotPop();
          setOtpSent(true);
          setStatusTone("info");
          setStatusMsg(
            `Письмо отправлено на ${cleanEmail}. Введите 6-значный код или перейдите по ссылке из письма.`
          );
        } else {
          const { data, error } = await client.auth.verifyOtp({
            email: cleanEmail,
            token: otpCode.trim(),
            type: "email",
          });
          if (error) {
            sound.playWrong();
            setStatusTone("error");
            setStatusMsg(translateSupabaseError(error.message));
            return;
          }
          if (data.user) {
            sound.playVictory();
            onAuthenticated({
              id: data.user.id,
              email: data.user.email ?? cleanEmail,
              name:
                (data.user.user_metadata?.player_name as string | undefined) ??
                null,
            });
          }
        }
      }
    } catch {
      setStatusTone("error");
      setStatusMsg("Ошибка соединения с Supabase. Попробуйте ещё раз.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh items-center justify-center px-4 py-10">
      <div
        className="pointer-events-none fixed left-[-10%] top-[-10%] h-[420px] w-[420px] rounded-full opacity-40 blur-3xl"
        style={{ background: "radial-gradient(circle, #7c3aed 0%, transparent 70%)" }}
      />
      <div
        className="pointer-events-none fixed bottom-[-10%] right-[-10%] h-[420px] w-[420px] rounded-full opacity-35 blur-3xl"
        style={{ background: "radial-gradient(circle, #22d3ee 0%, transparent 70%)" }}
      />

      <div
        onPointerDown={() => speakGreeting(false)}
        className="animate-card-enter relative z-10 w-full max-w-md overflow-hidden rounded-3xl border border-violet-400/30 bg-gradient-to-b from-[#21184a]/95 via-[#161133]/95 to-[#100d26]/95 p-6 shadow-2xl sm:p-8"
      >
        <div className="flex flex-col items-center text-center">
          {/* Speech Bubble */}
          <div className="mb-2.5 inline-flex items-center gap-2 rounded-2xl border border-lime-400/40 bg-[#1a143c]/95 px-3.5 py-2 shadow-lg shadow-lime-500/10">
            <span className="text-xs font-extrabold text-lime-300">
              «Привет! Я твой виртуальный помощник!»
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                speakGreeting(true);
              }}
              className="cursor-pointer rounded-full bg-lime-400/20 px-2 py-0.5 text-[11px] font-extrabold text-lime-200 transition hover:bg-lime-400/35"
              title="Прослушать приветствие"
            >
              {slimeSpeaking ? "🔊 Говорит..." : "🔊 Озвучить"}
            </button>
          </div>

          {/* Waving Slime Video (Segment 1: 0.0s - 2.25s) */}
          <button
            type="button"
            onClick={() => speakGreeting(true)}
            className="cursor-pointer focus:outline-none"
            aria-label="Слизень приветствует"
          >
            <SlimeVideo
              mode="wave"
              isSpeaking={slimeSpeaking}
              className="h-44 w-60 sm:h-48 sm:w-64"
            />
          </button>

          <span className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-violet-400/30 bg-violet-500/20 px-3 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-violet-200">
            🔒 Supabase Auth • Только для игроков
          </span>

          <h1 className="font-display mt-3 text-2xl font-extrabold text-white">
            {mode === "login"
              ? "Вход в LUMINA QUIZ"
              : mode === "register"
                ? "Регистрация игрока"
                : "Вход по коду из почты"}
          </h1>
          <p className="mt-1 text-xs font-semibold text-violet-200/80 sm:text-sm">
            Войдите или создайте аккаунт, чтобы играть и сохранять прогресс в лидерборде.
          </p>
        </div>

        {/* Tabs */}
        <div className="mt-5 grid grid-cols-3 gap-1 rounded-2xl border border-white/10 bg-[#0d0a1f] p-1">
          {(
            [
              { id: "login", label: "Вход" },
              { id: "register", label: "Регистрация" },
              { id: "otp", label: "Код / Ссылка" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                sound.playClick();
                setMode(t.id);
                setStatusMsg(null);
                setOtpSent(false);
              }}
              className={`cursor-pointer rounded-xl py-2 text-xs font-extrabold transition ${
                mode === t.id
                  ? "bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow"
                  : "text-violet-200/70 hover:text-white"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {statusMsg && (
          <div
            className={`animate-card-enter mt-4 rounded-2xl border px-4 py-3 text-xs font-bold leading-snug ${
              statusTone === "success"
                ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                : statusTone === "error"
                  ? "border-rose-400/50 bg-rose-500/20 text-rose-200"
                  : "border-sky-400/40 bg-sky-500/15 text-sky-200"
            }`}
          >
            {statusMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-3.5">
          {mode === "register" && (
            <div>
              <label
                htmlFor="auth-name"
                className="mb-1 block text-xs font-extrabold text-violet-200"
              >
                Имя в квиз-шоу
              </label>
              <input
                id="auth-name"
                type="text"
                maxLength={20}
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="Например, Алекс"
                className="w-full rounded-2xl border border-violet-400/35 bg-[#0e0b22] px-4 py-3 text-sm font-bold text-white placeholder:text-violet-300/40 focus:border-lime-400 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="mb-1 block text-xs font-extrabold text-violet-200"
            >
              Электронная почта
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-2xl border border-violet-400/35 bg-[#0e0b22] px-4 py-3 text-sm font-bold text-white placeholder:text-violet-300/40 focus:border-lime-400 focus:outline-none"
            />
          </div>

          {mode !== "otp" && (
            <div>
              <label
                htmlFor="auth-password"
                className="mb-1 block text-xs font-extrabold text-violet-200"
              >
                Пароль
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Минимум 6 символов"
                className="w-full rounded-2xl border border-violet-400/35 bg-[#0e0b22] px-4 py-3 text-sm font-bold text-white placeholder:text-violet-300/40 focus:border-lime-400 focus:outline-none"
              />
            </div>
          )}

          {mode === "otp" && otpSent && (
            <div>
              <label
                htmlFor="auth-otp"
                className="mb-1 block text-xs font-extrabold text-violet-200"
              >
                6-значный код из письма
              </label>
              <input
                id="auth-otp"
                type="text"
                inputMode="numeric"
                required
                maxLength={6}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                placeholder="123456"
                className="w-full rounded-2xl border border-lime-400/45 bg-[#0e0b22] px-4 py-3 text-center font-display text-xl font-extrabold tracking-[0.4em] text-lime-300 focus:border-lime-400 focus:outline-none"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-1 flex w-full cursor-pointer items-center justify-center rounded-2xl bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 py-3.5 font-display text-sm font-bold text-white shadow-lg shadow-violet-600/35 transition hover:scale-[1.02] hover:brightness-110 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading
              ? "Подождите..."
              : mode === "login"
                ? "Войти в игру →"
                : mode === "register"
                  ? "Создать аккаунт →"
                  : otpSent
                    ? "Подтвердить код →"
                    : "Отправить код на почту ✉️"}
          </button>
        </form>
      </div>
    </div>
  );
}
