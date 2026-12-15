"use client";

import React, { useMemo, useState } from "react";
import Image from "next/image";
import {
  ACHIEVEMENTS,
  CategoryId,
  QUEST_STAGES,
  QUIZ_CATEGORIES,
  QuestStage,
} from "@/lib/quiz-data";
import { PlayerState } from "@/lib/storage";
import { sound } from "@/lib/sound";

interface RadialMapProps {
  state: PlayerState;
  onStartStage: (stage: QuestStage) => void;
  onOpenWheel: () => void;
}

export function RadialMap({ state, onStartStage, onOpenWheel }: RadialMapProps) {
  const [selectedStageId, setSelectedStageId] = useState<number>(
    Math.min(state.currentStageId, QUEST_STAGES.length)
  );

  const completedCount = Object.keys(state.completedStages).length;
  const overallPercent = Math.round((completedCount / QUEST_STAGES.length) * 100);

  const activeStage =
    QUEST_STAGES.find((s) => s.id === selectedStageId) ?? QUEST_STAGES[0];
  const activeCatMeta =
    QUIZ_CATEGORIES.find((c) => c.id === activeStage.category) ?? QUIZ_CATEGORIES[0];

  // Calculate 4-axis skill radar percentages (matching Image 1 central diamond!)
  const radarMetrics = useMemo(() => {
    const calcPct = (
      cats: Array<Exclude<CategoryId, "blitz" | "ai">>,
      fallback: number
    ) => {
      let c = 0;
      let a = 0;
      cats.forEach((k) => {
        c += state.categoryStats[k]?.correct ?? 0;
        a += state.categoryStats[k]?.answered ?? 0;
      });
      if (a === 0) return fallback;
      return Math.max(22, Math.min(100, Math.round((c / a) * 100)));
    };

    const school = calcPct(["school"], 65);
    const space = calcPct(["space"], 55);
    const mind = calcPct(["philosophy", "psychology"], 60);
    const world = calcPct(["world"], 70);

    return { school, space, mind, world };
  }, [state.categoryStats]);

  // SVG diamond polygon points (center = 100,100; max radius = 64)
  const diamondPoints = useMemo(() => {
    const r = 64;
    const topY = 100 - (radarMetrics.school / 100) * r;
    const rightX = 100 + (radarMetrics.space / 100) * r;
    const bottomY = 100 + (radarMetrics.mind / 100) * r;
    const leftX = 100 - (radarMetrics.world / 100) * r;
    return `100,${topY} ${rightX},100 100,${bottomY} ${leftX},100`;
  }, [radarMetrics]);

  // Circular ring circumference for header progress
  const ringR = 26;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC - (overallPercent / 100) * ringC;

  // Position 12 nodes evenly around a smooth ellipse/circle (responsive SVG/absolute container)
  const nodes = useMemo(() => {
    return QUEST_STAGES.map((stage, idx) => {
      // Start at bottom-left (~135 deg) and sweep clockwise like a game board
      const angleDeg = 132 + idx * (326 / QUEST_STAGES.length);
      const rad = (angleDeg * Math.PI) / 180;
      const rx = 43.5; // % of container half-width
      const ry = 42.5; // % of container half-height
      const left = 50 + rx * Math.cos(rad);
      const top = 50 + ry * Math.sin(rad);
      return { stage, left, top };
    });
  }, []);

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
      {/* Top Progress Header Card (Image 1 style) */}
      <div className="relative overflow-hidden rounded-3xl border border-violet-400/20 bg-gradient-to-r from-[#22194a]/95 via-[#2a1d5c]/90 to-[#1f1744]/95 p-4 shadow-xl shadow-indigo-950/50 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {/* Circular % ring */}
            <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
              <svg className="h-16 w-16 -rotate-90" viewBox="0 0 64 64">
                <circle
                  cx="32"
                  cy="32"
                  r={ringR}
                  fill="none"
                  stroke="rgba(255,255,255,0.1)"
                  strokeWidth="6"
                />
                <circle
                  cx="32"
                  cy="32"
                  r={ringR}
                  fill="none"
                  stroke="url(#ringGrad)"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={ringC}
                  strokeDashoffset={ringOffset}
                  className="transition-all duration-700"
                />
                <defs>
                  <linearGradient id="ringGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#a855f7" />
                    <stop offset="100%" stopColor="#38bdf8" />
                  </linearGradient>
                </defs>
              </svg>
              <span className="absolute text-sm font-extrabold text-white">
                {overallPercent}%
              </span>
            </div>

            <div>
              <div className="flex items-baseline gap-2">
                <span className="font-display text-xl font-bold text-white sm:text-2xl">
                  {completedCount} / {QUEST_STAGES.length} Этапов
                </span>
              </div>
              <p className="text-xs font-semibold text-violet-200/80 sm:text-sm">
                Отличный темп! Открывай новые темы и собирай звёзды 💪
              </p>
              <div className="mt-2 h-2 w-44 overflow-hidden rounded-full bg-white/10 sm:w-60">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-400 to-sky-400 transition-all duration-500"
                  style={{ width: `${Math.max(8, overallPercent)}%` }}
                />
              </div>
            </div>
          </div>

          {/* Treasure Chest / Wheel shortcut */}
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onOpenWheel();
            }}
            className="group flex items-center gap-3 rounded-2xl border border-amber-400/30 bg-gradient-to-br from-amber-500/20 to-violet-600/25 px-3.5 py-2.5 transition-all hover:scale-[1.03] hover:border-amber-300/55 active:scale-95"
          >
            <span className="text-3xl transition-transform group-hover:rotate-6">🎁</span>
            <div className="text-left">
              <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                Сундук дня
              </div>
              <div className="text-xs font-semibold text-violet-100/85">
                Крутить колесо →
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* Main Split: Radial Quest Path + Active Stage & Radar */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Circular Glowing Path + Central Skill Radar (Image 1 centerpiece) */}
        <div className="relative flex aspect-square w-full items-center justify-center rounded-3xl border border-violet-400/20 bg-gradient-to-b from-[#23174f]/90 via-[#1a133d]/95 to-[#140f30]/95 p-4 shadow-2xl lg:col-span-7">
          {/* Dotted orbital ring */}
          <div className="pointer-events-none absolute inset-[10.5%] rounded-full border-2 border-dashed border-violet-300/20" />

          {/* Central Skill Radar Circle */}
          <div className="relative z-10 flex h-[54%] w-[54%] flex-col items-center justify-center rounded-full border border-violet-300/20 bg-[#120d2a]/90 p-3 shadow-inner shadow-violet-950">
            {/* Axis Labels */}
            <span className="absolute top-2.5 text-[10px] font-bold text-emerald-300 sm:text-xs">
              📚 Школа
            </span>
            <span className="absolute right-2 text-[10px] font-bold text-sky-300 sm:text-xs">
              🪐 Космос
            </span>
            <span className="absolute bottom-2.5 text-[10px] font-bold text-fuchsia-300 sm:text-xs">
              🧠 Идеи
            </span>
            <span className="absolute left-2.5 text-[10px] font-bold text-amber-300 sm:text-xs">
              🌍 Мир
            </span>

            <svg viewBox="0 0 200 200" className="h-[74%] w-[74%]">
              <defs>
                <linearGradient id="radarFill" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#a855f7" stopOpacity="0.6" />
                  <stop offset="50%" stopColor="#38bdf8" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.55" />
                </linearGradient>
                <linearGradient id="radarStroke" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#c084fc" />
                  <stop offset="50%" stopColor="#38bdf8" />
                  <stop offset="100%" stopColor="#fbbf24" />
                </linearGradient>
              </defs>

              {/* Grid diamonds */}
              {[0.35, 0.65, 1].map((scale, idx) => {
                const d = 64 * scale;
                return (
                  <polygon
                    key={idx}
                    points={`100,${100 - d} ${100 + d},100 100,${100 + d} ${100 - d},100`}
                    fill="none"
                    stroke="rgba(255,255,255,0.12)"
                    strokeWidth="1"
                  />
                );
              })}

              {/* Cross axes */}
              <line x1="100" y1="32" x2="100" y2="168" stroke="rgba(255,255,255,0.12)" />
              <line x1="32" y1="100" x2="168" y2="100" stroke="rgba(255,255,255,0.12)" />

              {/* Player skill polygon */}
              <polygon
                points={diamondPoints}
                fill="url(#radarFill)"
                stroke="url(#radarStroke)"
                strokeWidth="2.5"
                strokeLinejoin="round"
                className="transition-all duration-500"
              />

              {/* Vertices */}
              {diamondPoints.split(" ").map((pt, i) => {
                const [cx, cy] = pt.split(",");
                return <circle key={i} cx={cx} cy={cy} r="3.8" fill="#ffffff" />;
              })}
            </svg>

            <div className="-mt-1 text-center">
              <div className="font-display text-lg font-extrabold leading-none text-white sm:text-2xl">
                {overallPercent}%
              </div>
              <div className="text-[10px] font-semibold text-violet-200/70">
                Общий прогресс
              </div>
            </div>
          </div>

          {/* 12 Circular Stage Nodes */}
          {nodes.map(({ stage, left, top }) => {
            const stars = state.completedStages[stage.id] ?? 0;
            const isCompleted = stars > 0;
            const isCurrent = stage.id === state.currentStageId;
            const isUnlocked = stage.id <= state.currentStageId || isCompleted;
            const isSelected = stage.id === selectedStageId;

            return (
              <button
                key={stage.id}
                type="button"
                onClick={() => {
                  sound.playClick();
                  setSelectedStageId(stage.id);
                }}
                style={{
                  left: `${left}%`,
                  top: `${top}%`,
                  transform: "translate(-50%, -50%)",
                }}
                className={`group absolute z-20 flex h-11 w-11 flex-col items-center justify-center rounded-2xl border text-sm font-extrabold transition-all duration-200 sm:h-13 sm:w-13 ${
                  isSelected
                    ? "scale-110 border-amber-300 bg-gradient-to-b from-violet-500 to-purple-700 text-white shadow-[0_0_24px_rgba(168,85,247,0.85)]"
                    : isCurrent
                      ? "animate-pulse-glow border-violet-300 bg-gradient-to-b from-violet-500 to-indigo-700 text-white"
                      : isCompleted
                        ? "border-violet-300/60 bg-gradient-to-b from-purple-500/90 to-indigo-700/90 text-white shadow-md shadow-purple-950/60 hover:scale-105"
                        : isUnlocked
                          ? "border-white/30 bg-[#2d2557] text-violet-100 hover:scale-105"
                          : "border-white/15 bg-[#2a2740]/80 text-slate-400 hover:border-white/30"
                }`}
              >
                {isCurrent && (
                  <span className="absolute -top-3 text-xs text-amber-400 drop-shadow">
                    ▼
                  </span>
                )}
                <span className="leading-none">{stage.id}</span>
                {isCompleted ? (
                  <span className="mt-0.5 text-[9px] leading-none text-amber-300">
                    {"★".repeat(stars)}
                  </span>
                ) : !isUnlocked ? (
                  <span className="mt-0.5 text-[9px] leading-none opacity-75">🔒</span>
                ) : (
                  <span className="mt-0.5 text-[9px] leading-none text-lime-300">GO</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Right column: Active Stage Card + Mastery Breakdown (Image 1 bottom card) */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          <div className="flex flex-1 flex-col justify-between rounded-3xl border border-violet-400/25 bg-[#1b153c]/95 p-5 shadow-xl">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-500/25 px-3 py-1 text-xs font-extrabold text-violet-200 border border-violet-400/30">
                  <span>{activeCatMeta.icon}</span>
                  Этап {activeStage.id} • {activeCatMeta.shortTitle}
                </span>
                <span className="text-xs font-bold text-amber-300">
                  +{activeStage.rewardCoins} 🪙
                </span>
              </div>

              <h3 className="font-display mt-3 text-xl font-bold text-white">
                {activeStage.title}
              </h3>
              <p className="mt-1 text-sm text-violet-200/80">
                {activeStage.description}
              </p>

              {/* Mini mastery bars */}
              <div className="mt-5 grid grid-cols-2 gap-3">
                {[
                  { label: "📚 Школа", val: radarMetrics.school, color: "bg-emerald-400" },
                  { label: "🪐 Космос", val: radarMetrics.space, color: "bg-sky-400" },
                  { label: "🧠 Идеи", val: radarMetrics.mind, color: "bg-fuchsia-400" },
                  { label: "🌍 Мир", val: radarMetrics.world, color: "bg-amber-400" },
                ].map((bar) => (
                  <div
                    key={bar.label}
                    className="rounded-xl border border-white/10 bg-white/[0.04] p-2.5"
                  >
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-violet-100">{bar.label}</span>
                      <span className="text-white/90">{bar.val}%</span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div
                        className={`h-full rounded-full ${bar.color} transition-all duration-500`}
                        style={{ width: `${bar.val}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onStartStage(activeStage);
              }}
              className="mt-6 flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 px-5 py-3.5 font-display text-base font-bold text-white shadow-lg shadow-violet-600/35 transition-all hover:scale-[1.02] hover:brightness-110 active:scale-95"
            >
              <span>Продолжить этап {activeStage.id}</span>
              <span>→</span>
            </button>
          </div>

          {/* Mini Mascot Companion Banner */}
          <div className="flex items-center gap-3.5 rounded-3xl border border-lime-400/25 bg-gradient-to-r from-lime-500/10 via-[#1b1640] to-violet-600/15 p-3.5">
            <Image
              src="/mascot.png"
              alt="Слаймик"
              width={260}
              height={210}
              className="h-12 w-auto shrink-0 drop-shadow-[0_4px_12px_rgba(163,230,53,0.4)]"
            />
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-lime-300">
                Слаймик на связи!
              </div>
              <p className="text-xs leading-snug text-violet-100/80">
                Отвечай без ошибок, чтобы запускать комбо-вылет и забирать 3 звезды на каждом этапе.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Achievements Shelf (Image 1 bottom row) */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-display text-lg font-bold text-white">Достижения</h3>
          <span className="text-xs font-semibold text-violet-300">
            Открыто{" "}
            {
              ACHIEVEMENTS.filter((a) => getMetricValue(a.metric) >= a.target)
                .length
            }{" "}
            из {ACHIEVEMENTS.length}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {ACHIEVEMENTS.map((ach) => {
            const val = getMetricValue(ach.metric);
            const unlocked = val >= ach.target;
            const pct = Math.min(100, Math.round((val / ach.target) * 100));

            return (
              <div
                key={ach.id}
                className={`rounded-2xl border p-3.5 transition-all ${
                  unlocked
                    ? "border-amber-400/40 bg-gradient-to-b from-[#281f54] to-[#1a1438] shadow-lg shadow-purple-950/40"
                    : "border-white/10 bg-[#171333]/85 opacity-80"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br ${ach.color} text-xl shadow`}
                  >
                    {ach.icon}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                      unlocked
                        ? "bg-lime-400/20 text-lime-300"
                        : "bg-white/10 text-violet-200/70"
                    }`}
                  >
                    {unlocked ? "Готово" : `${val}/${ach.target}`}
                  </span>
                </div>
                <div className="mt-2.5 text-sm font-extrabold text-white">
                  {ach.title}
                </div>
                <p className="mt-0.5 text-[11px] leading-snug text-violet-200/70">
                  {ach.description}
                </p>
                <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-white/10">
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
