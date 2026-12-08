"use client";

import React, { useSyncExternalStore } from "react";
import { ACHIEVEMENTS } from "@/lib/quiz-data";
import {
  PlayerState,
  getClientTodayKey,
  getServerTodayKey,
  subscribeTodayKey,
} from "@/lib/storage";
import { sound } from "@/lib/sound";

interface StreakViewProps {
  state: PlayerState;
  onClaimDailyStreak: () => void;
  onBuyShield: () => void;
  onOpenWheel: () => void;
}

const WEEK_DAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

export function StreakView({
  state,
  onClaimDailyStreak,
  onBuyShield,
  onOpenWheel,
}: StreakViewProps) {
  const todayKey = useSyncExternalStore(
    subscribeTodayKey,
    getClientTodayKey,
    getServerTodayKey
  );
  const claimedToday = Boolean(todayKey) && state.lastCheckInDate === todayKey;
  const xpMultiplierPct = Math.min(50, state.streakDays * 5);

  const getMetricValue = (metric: (typeof ACHIEVEMENTS)[number]["metric"]) => {
    switch (metric) {
      case "totalCorrect":
        return state.totalCorrect;
      case "streakDays":
        return state.streakDays;
      case "bestCombo":
        return state.bestCombo;
      case "roundsCompleted":
        return state.roundsCompleted;
      case "gems":
        return state.gems;
    }
  };

  return (
    <div className="animate-card-enter mx-auto flex w-full max-w-4xl flex-col gap-5">
      {/* Top Streak Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl border border-orange-400/30 bg-gradient-to-br from-[#2f173c] via-[#1f133b] to-[#140e2c] p-5 shadow-2xl sm:p-7">
        <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
          <div className="flex items-center gap-4">
            <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-3xl border border-orange-400/40 bg-gradient-to-br from-orange-500/30 to-rose-500/20 text-5xl shadow-[0_0_30px_rgba(249,115,22,0.35)]">
              🔥
            </div>
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-orange-500/20 px-3 py-0.5 text-xs font-extrabold text-orange-300">
                СТРИК-ДНИ АКТИВНЫ
              </div>
              <h2 className="font-display mt-1.5 text-2xl font-extrabold text-white sm:text-3xl">
                {state.streakDays} {state.streakDays === 1 ? "день" : state.streakDays < 5 ? "дня" : "дней"} подряд!
              </h2>
              <p className="mt-1 text-xs font-semibold text-violet-200/80 sm:text-sm">
                Бонус к опыту: <span className="font-extrabold text-lime-300">+{xpMultiplierPct}% XP</span> за серию дней
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={claimedToday}
            onClick={() => {
              sound.playVictory();
              onClaimDailyStreak();
            }}
            className={`w-full cursor-pointer rounded-2xl px-6 py-3.5 font-display text-sm font-bold shadow-lg transition md:w-auto ${
              claimedToday
                ? "border border-emerald-400/35 bg-emerald-500/20 text-emerald-200 cursor-default"
                : "bg-gradient-to-r from-orange-500 via-amber-500 to-rose-500 text-slate-950 shadow-orange-500/30 hover:scale-[1.03] active:scale-95"
            }`}
          >
            {claimedToday
              ? "✓ Сегодня отмечено!"
              : "Отметиться сегодня (+50 🪙, +100 XP)"}
          </button>
        </div>

        {/* 7-day calendar strip */}
        <div className="mt-6 grid grid-cols-7 gap-2">
          {WEEK_DAYS.map((day, idx) => {
            const active = state.weekDaysClaimed.includes(idx);
            return (
              <div
                key={day}
                className={`flex flex-col items-center rounded-2xl border py-2.5 transition ${
                  active
                    ? "border-orange-400/50 bg-gradient-to-b from-orange-500/25 to-amber-500/10 text-white"
                    : "border-white/10 bg-white/[0.03] text-violet-300/60"
                }`}
              >
                <span className="text-[11px] font-bold">{day}</span>
                <span className="mt-1 text-lg">{active ? "🔥" : "⚪"}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Streak Protection + Daily Gift Wheel Row */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="flex items-center justify-between gap-4 rounded-3xl border border-emerald-400/25 bg-[#171336]/95 p-5">
          <div>
            <div className="flex items-center gap-2 text-sm font-extrabold text-emerald-300">
              <span>🛡️ Защита стрика</span>
              <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-xs">
                В запасе: {state.streakShields}
              </span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-violet-200/80">
              Щит сохранит твой стрик, даже если ты пропустишь день или ошибёшься в сложном раунде.
            </p>
            <button
              type="button"
              disabled={state.gems < 1}
              onClick={() => {
                sound.playClick();
                onBuyShield();
              }}
              className="mt-3 cursor-pointer rounded-xl border border-emerald-400/40 bg-emerald-500/20 px-4 py-2 text-xs font-extrabold text-emerald-200 transition hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Купить щит за 1 💎
            </button>
          </div>
          <div className="text-4xl">🛡️</div>
        </div>

        <div className="flex items-center justify-between gap-4 rounded-3xl border border-sky-400/25 bg-gradient-to-r from-[#171336] to-[#1b224f] p-5">
          <div>
            <div className="text-sm font-extrabold text-sky-300">
              🎁 Колесо Подарков
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-violet-200/80">
              Каждый день — бесплатное вращение колеса за синими кристаллами, монетами и XP!
            </p>
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onOpenWheel();
              }}
              className="mt-3 cursor-pointer rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 px-4 py-2 text-xs font-extrabold text-white shadow hover:brightness-110 active:scale-95"
            >
              Открыть колесо →
            </button>
          </div>
          <div className="animate-gem-float text-5xl">💎</div>
        </div>
      </div>

      {/* Achievements Grid */}
      <div className="rounded-3xl border border-violet-400/20 bg-[#161233]/95 p-5">
        <h3 className="font-display text-lg font-bold text-white">
          Трофеи и достижения
        </h3>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ACHIEVEMENTS.map((ach) => {
            const val = getMetricValue(ach.metric);
            const done = val >= ach.target;
            const pct = Math.min(100, Math.round((val / ach.target) * 100));

            return (
              <div
                key={ach.id}
                className={`rounded-2xl border p-4 ${
                  done
                    ? "border-amber-400/45 bg-gradient-to-b from-[#292057] to-[#1a1439]"
                    : "border-white/10 bg-white/[0.03]"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${ach.color} text-2xl`}
                  >
                    {ach.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-extrabold text-white">
                        {ach.title}
                      </span>
                      <span className="text-xs font-bold text-violet-300">
                        {Math.min(val, ach.target)}/{ach.target}
                      </span>
                    </div>
                    <p className="text-xs text-violet-200/70">{ach.description}</p>
                  </div>
                </div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full rounded-full bg-gradient-to-r ${ach.color} transition-all duration-500`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
