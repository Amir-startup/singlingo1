"use client";

import React, { useRef, useState } from "react";
import Image from "next/image";
import { sound } from "@/lib/sound";
import { setSupabaseAuthSession } from "@/lib/supabase";

interface EmailAuthGateProps {
  onAuthenticated: (email: string) => void;
}

export function EmailAuthGate({ onAuthenticated }: EmailAuthGateProps) {
  const [step, setStep] = useState<"email" | "code" | "success">("email");
  const [email, setEmail] = useState("");
  const [digits, setDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [loading, setLoading] = useState(false);

  const [attemptsLeft, setAttemptsLeft] = useState(3);
  const [sendsUsed, setSendsUsed] = useState(0);
  const [maxSends, setMaxSends] = useState(5);
  const [locked, setLocked] = useState(false);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [statusTone, setStatusTone] = useState<"info" | "warn" | "error" | "success">("info");

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  const handleSendCode = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) return;

    setLoading(true);
    setStatusMsg(null);
    sound.playClick();

    try {
      const res = await fetch("/api/auth/send-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmed }),
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        setStatusTone(data.status === "locked" ? "error" : "warn");
        setStatusMsg(data.message || "Не удалось отправить код.");
        if (data.status === "locked") setLocked(true);
        if (typeof data.attemptsLeft === "number") setAttemptsLeft(data.attemptsLeft);
        if (typeof data.sendsUsed === "number") setSendsUsed(data.sendsUsed);
        return;
      }

      setEmail(data.email || trimmed);
      setAttemptsLeft(data.attemptsLeft ?? 3);
      setSendsUsed(data.sendsUsed ?? 1);
      setMaxSends(data.maxSends ?? 5);
      setLocked(false);
      setDigits(["", "", "", "", "", ""]);
      setStatusTone("info");
      setStatusMsg(data.message);
      setStep("code");

      window.setTimeout(() => inputRefs.current[0]?.focus(), 80);
    } catch {
      setStatusTone("error");
      setStatusMsg("Ошибка сети при отправке кода. Попробуйте ещё раз.");
    } finally {
      setLoading(false);
    }
  };

  const submitCode = async (codeStr: string) => {
    if (codeStr.length !== 6 || loading || locked) return;
    setLoading(true);
    setStatusMsg(null);

    try {
      const res = await fetch("/api/auth/verify-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase(), code: codeStr }),
      });
      const data = await res.json();

      if (res.ok && data.ok) {
        if (data.supabaseSession?.access_token && data.supabaseSession?.refresh_token) {
          await setSupabaseAuthSession(data.supabaseSession);
        }
        sound.playVictory();
        window.setTimeout(() => sound.playMascotPop(), 140);
        setStep("success");
        setStatusTone("success");
        setStatusMsg("Почта подтверждена! Добро пожаловать в шоу!");
        window.setTimeout(() => {
          onAuthenticated(data.email || email.trim().toLowerCase());
        }, 850);
        return;
      }

      sound.playWrong();
      if (typeof data.attemptsLeft === "number") setAttemptsLeft(data.attemptsLeft);
      if (typeof data.sendsUsed === "number") setSendsUsed(data.sendsUsed);
      if (typeof data.maxSends === "number") setMaxSends(data.maxSends);

      if (data.status === "code_resent") {
        setDigits(["", "", "", "", "", ""]);
        setStatusTone("warn");
        setStatusMsg(data.message);
        window.setTimeout(() => inputRefs.current[0]?.focus(), 60);
      } else if (data.status === "locked") {
        setLocked(true);
        setStatusTone("error");
        setStatusMsg(data.message);
      } else {
        setStatusTone("error");
        setStatusMsg(data.message || "Неверный 6-значный код.");
        setDigits(["", "", "", "", "", ""]);
        window.setTimeout(() => inputRefs.current[0]?.focus(), 60);
      }
    } catch {
      setStatusTone("error");
      setStatusMsg("Ошибка проверки кода. Попробуйте снова.");
    } finally {
      setLoading(false);
    }
  };

  const handleDigitChange = (idx: number, rawVal: string) => {
    if (locked || loading) return;
    const onlyNums = rawVal.replace(/\D/g, "");

    if (!onlyNums) {
      const next = [...digits];
      next[idx] = "";
      setDigits(next);
      return;
    }

    // Если вставили сразу несколько цифр
    if (onlyNums.length > 1) {
      const next = [...digits];
      for (let i = 0; i < 6 && i + idx < 6; i++) {
        next[idx + i] = onlyNums[i] ?? "";
      }
      setDigits(next);
      const joined = next.join("");
      if (joined.length === 6) {
        submitCode(joined);
      } else {
        const focusIdx = Math.min(5, idx + onlyNums.length);
        inputRefs.current[focusIdx]?.focus();
      }
      return;
    }

    const next = [...digits];
    next[idx] = onlyNums[0];
    setDigits(next);

    if (idx < 5) {
      inputRefs.current[idx + 1]?.focus();
    } else {
      const joined = next.join("");
      if (joined.length === 6) {
        submitCode(joined);
      }
    }
  };

  const handleDigitKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !digits[idx] && idx > 0) {
      inputRefs.current[idx - 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    const next = ["", "", "", "", "", ""];
    for (let i = 0; i < pasted.length; i++) {
      next[i] = pasted[i];
    }
    setDigits(next);
    if (pasted.length === 6) {
      submitCode(pasted);
    } else {
      inputRefs.current[Math.min(5, pasted.length)]?.focus();
    }
  };

  return (
    <div className="relative flex min-h-dvh items-center justify-center px-4 py-10">
      {/* Ambient glows */}
      <div
        className="pointer-events-none fixed left-[-10%] top-[-10%] h-[420px] w-[420px] rounded-full opacity-40 blur-3xl"
        style={{ background: "radial-gradient(circle, #7c3aed 0%, transparent 70%)" }}
      />
      <div
        className="pointer-events-none fixed bottom-[-10%] right-[-10%] h-[420px] w-[420px] rounded-full opacity-35 blur-3xl"
        style={{ background: "radial-gradient(circle, #22d3ee 0%, transparent 70%)" }}
      />

      <div className="animate-card-enter relative z-10 w-full max-w-md overflow-hidden rounded-3xl border border-violet-400/30 bg-gradient-to-b from-[#21184a]/95 via-[#161133]/95 to-[#100d26]/95 p-6 shadow-2xl sm:p-8">
        {/* Header with Mascot */}
        <div className="flex flex-col items-center text-center">
          <div className={step === "success" ? "animate-mascot-victory" : "animate-mascot-idle"}>
            <Image
              src="/mascot.png"
              alt="Слаймик"
              width={260}
              height={210}
              priority
              className="h-24 w-auto drop-shadow-[0_12px_24px_rgba(163,230,53,0.45)]"
            />
          </div>

          <span className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-violet-400/30 bg-violet-500/20 px-3 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-violet-200">
            🔒 Доступ только после регистрации по почте
          </span>

          <h1 className="font-display mt-3 text-2xl font-extrabold text-white">
            {step === "email"
              ? "Вход и регистрация"
              : step === "code"
                ? "Введите 6-значный код"
                : "Доступ открыт!"}
          </h1>

          <p className="mt-1.5 text-xs font-semibold leading-relaxed text-violet-200/80 sm:text-sm">
            {step === "email"
              ? "Укажите любую вашу почту (Gmail, Mail.ru, Яндекс, Outlook и др.) — мы отправим 6-значный код подтверждения."
              : step === "code"
                ? `Письмо отправлено на ${email}. На каждый код даётся 3 попытки (до 5 отправок).`
                : "Перенаправляем вас на главную сцену квиз-шоу..."}
          </p>
        </div>

        {/* Status Alert */}
        {statusMsg && (
          <div
            className={`animate-card-enter mt-4 rounded-2xl border px-4 py-3 text-xs font-bold leading-snug ${
              statusTone === "success"
                ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                : statusTone === "warn"
                  ? "border-amber-400/50 bg-amber-500/20 text-amber-200"
                  : statusTone === "error"
                    ? "border-rose-400/50 bg-rose-500/20 text-rose-200"
                    : "border-sky-400/40 bg-sky-500/15 text-sky-200"
            }`}
          >
            {statusMsg}
          </div>
        )}

        {step === "email" && (
          <form onSubmit={handleSendCode} className="mt-6 flex flex-col gap-3.5">
            <div>
              <label
                htmlFor="email-input"
                className="mb-1.5 block text-xs font-extrabold text-violet-200"
              >
                Электронная почта
              </label>
              <input
                id="email-input"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-2xl border border-violet-400/35 bg-[#0e0b22] px-4 py-3 text-sm font-bold text-white placeholder:text-violet-300/40 focus:border-lime-400 focus:outline-none"
                autoFocus
              />
            </div>

            <button
              type="submit"
              disabled={loading || !email.trim()}
              className="mt-1 flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 py-3.5 font-display text-sm font-bold text-white shadow-lg shadow-violet-600/35 transition hover:scale-[1.02] hover:brightness-110 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? "Отправляем код..." : "Отправить 6-значный код ✉️"}
            </button>
          </form>
        )}

        {step === "code" && (
          <div className="mt-6 flex flex-col gap-4">
            {/* Attempt & Resend Counters */}
            <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2 font-bold text-violet-200">
                <span>Попытки:</span>
                <span className="flex items-center gap-1">
                  {[1, 2, 3].map((dot) => (
                    <span
                      key={dot}
                      className={`h-2.5 w-2.5 rounded-full transition ${
                        dot <= attemptsLeft
                          ? "bg-lime-400 shadow-[0_0_8px_rgba(163,230,53,0.8)]"
                          : "bg-rose-500/40"
                      }`}
                    />
                  ))}
                </span>
                <span className="font-extrabold text-white">{attemptsLeft}/3</span>
              </div>
              <div className="font-bold text-violet-300">
                Отправка:{" "}
                <span className="font-extrabold text-white">
                  {sendsUsed}/{maxSends}
                </span>
              </div>
            </div>

            {/* 6 Digit Boxes */}
            <div className="grid grid-cols-6 gap-2">
              {digits.map((d, idx) => (
                <input
                  key={idx}
                  ref={(el) => {
                    inputRefs.current[idx] = el;
                  }}
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  disabled={locked || loading}
                  value={d}
                  onChange={(e) => handleDigitChange(idx, e.target.value)}
                  onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                  onPaste={handlePaste}
                  aria-label={`Цифра ${idx + 1}`}
                  className="h-13 w-full rounded-2xl border border-violet-400/40 bg-[#0d0a20] text-center font-display text-xl font-extrabold text-lime-300 transition focus:border-lime-400 focus:ring-2 focus:ring-lime-400/25 focus:outline-none disabled:opacity-40"
                />
              ))}
            </div>

            <button
              type="button"
              disabled={locked || loading || digits.join("").length !== 6}
              onClick={() => submitCode(digits.join(""))}
              className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-lime-400 to-emerald-400 py-3.5 font-display text-sm font-black text-slate-950 shadow-lg shadow-lime-500/25 transition hover:brightness-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {loading ? "Проверяем код..." : "Подтвердить и войти →"}
            </button>

            <div className="flex items-center justify-between gap-2 text-xs font-bold">
              <button
                type="button"
                disabled={loading || locked || sendsUsed >= maxSends}
                onClick={() => handleSendCode()}
                className="cursor-pointer text-sky-300 hover:text-sky-200 disabled:cursor-not-allowed disabled:opacity-45"
              >
                Отправить новый код ({sendsUsed}/{maxSends})
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setStep("email");
                  setStatusMsg(null);
                  setLocked(false);
                }}
                className="cursor-pointer text-violet-300 hover:text-white"
              >
                Изменить почту
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
