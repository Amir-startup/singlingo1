"use client";

import React, { useMemo, useState } from "react";
import Image from "next/image";
import { WHEEL_SLICES, WheelSlice } from "@/lib/quiz-data";
import { sound } from "@/lib/sound";

interface WheelModalProps {
  open: boolean;
  canSpinFree: boolean;
  coins: number;
  onClose: () => void;
  onClaimPrize: (slice: WheelSlice, usedCoins: boolean) => void;
}

export function WheelModal({
  open,
  canSpinFree,
  coins,
  onClose,
  onClaimPrize,
}: WheelModalProps) {
  const [spinning, setSpinning] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [wonSlice, setWonSlice] = useState<WheelSlice | null>(null);

  const sliceAngle = 360 / WHEEL_SLICES.length;

  const conicGradient = useMemo(() => {
    const stops = WHEEL_SLICES.map((s, idx) => {
      const start = idx * sliceAngle;
      const end = (idx + 1) * sliceAngle;
      return `${s.color} ${start}deg ${end}deg`;
    });
    return `conic-gradient(${stops.join(", ")})`;
  }, [sliceAngle]);

  if (!open) return null;

  const handleSpin = (paid: boolean) => {
    if (spinning) return;
    if (paid && coins < 80) return;

    setWonSlice(null);
    setSpinning(true);
    sound.playClick();

    const targetIdx = Math.floor(Math.random() * WHEEL_SLICES.length);
    const chosen = WHEEL_SLICES[targetIdx];

    // Align target slice center with top pointer (0 deg)
    const sliceCenter = targetIdx * sliceAngle + sliceAngle / 2;
    const targetMod = (360 - sliceCenter + 360) % 360;
    const currentMod = rotation % 360;
    const delta = (targetMod - currentMod + 360) % 360;
    const extraSpins = 360 * 5;
    const nextRotation = rotation + extraSpins + delta;

    setRotation(nextRotation);

    // Subtle wheel ticks during spin
    [350, 750, 1200, 1750, 2350, 3000].forEach((ms) => {
      window.setTimeout(() => sound.playWheelTick(), ms);
    });

    window.setTimeout(() => {
      setSpinning(false);
      setWonSlice(chosen);
      sound.playVictory();
      window.setTimeout(() => sound.playMascotPop(), 150);
      onClaimPrize(chosen, paid);
    }, 3900);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Подарок дня — Колесо Удачи"
    >
      <div className="animate-card-enter relative flex w-full max-w-md flex-col items-center overflow-hidden rounded-3xl border border-violet-400/30 bg-gradient-to-b from-[#1e1645] via-[#131029] to-[#0d0b1a] p-6 text-center shadow-2xl">
        <button
          type="button"
          onClick={() => {
            sound.playClick();
            onClose();
          }}
          className="absolute right-4 top-4 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-white/5 text-sm font-bold text-white/80 hover:bg-white/15"
        >
          ✕
        </button>

        <div className="text-xs font-extrabold uppercase tracking-widest text-sky-300">
          Подарок дня
        </div>

        {/* Win Display or Gem Preview (Image 2 Screen 2!) */}
        <div className="mt-3 flex min-h-[126px] flex-col items-center justify-center">
          {wonSlice ? (
            <div className="animate-mascot-victory flex flex-col items-center">
              <div className="flex items-center gap-3">
                <Image
                  src="/mascot.png"
                  alt="Слаймик радуется"
                  width={260}
                  height={210}
                  className="h-16 w-auto drop-shadow-[0_8px_20px_rgba(163,230,53,0.5)]"
                />
                <span className="animate-gem-float text-5xl drop-shadow-[0_0_24px_rgba(56,189,248,0.8)]">
                  {wonSlice.rewardType === "gems"
                    ? "💎"
                    : wonSlice.rewardType === "shield"
                      ? "🛡️"
                      : wonSlice.rewardType === "xp"
                        ? "⚡"
                        : "🪙"}
                </span>
              </div>
              <h3 className="font-display mt-2 text-xl font-extrabold text-white">
                Вы выиграли: {wonSlice.label}!
              </h3>
              <p className="text-xs font-bold text-lime-300">{wonSlice.sublabel} начислено</p>
            </div>
          ) : (
            <div className="flex flex-col items-center">
              <div className="animate-gem-float text-6xl drop-shadow-[0_0_28px_rgba(56,189,248,0.85)]">
                💎
              </div>
              <h3 className="font-display mt-2 text-lg font-bold text-white">
                Крути колесо за призами!
              </h3>
              <p className="text-xs text-violet-200/75">
                Синие кристаллы, монеты, XP и щит для стрика
              </p>
            </div>
          )}
        </div>

        {/* Wheel */}
        <div className="relative mt-4 flex items-center justify-center">
          {/* Top White Pointer (Image 2 Screen 2) */}
          <div className="absolute -top-3 z-20 h-0 w-0 border-x-[12px] border-t-[20px] border-x-transparent border-t-white drop-shadow-[0_4px_10px_rgba(255,255,255,0.6)]" />

          <div
            className="relative h-64 w-64 rounded-full border-4 border-white/25 shadow-[0_0_45px_rgba(139,92,246,0.45)] sm:h-72 sm:w-72"
            style={{
              background: conicGradient,
              transform: `rotate(${rotation}deg)`,
              transition: spinning
                ? "transform 3.85s cubic-bezier(0.12, 0.88, 0.18, 1)"
                : "none",
              willChange: "transform",
            }}
          >
            {WHEEL_SLICES.map((slice, idx) => {
              const deg = idx * sliceAngle + sliceAngle / 2;
              return (
                <div
                  key={slice.id}
                  className="pointer-events-none absolute inset-0 flex justify-center pt-5"
                  style={{ transform: `rotate(${deg}deg)` }}
                >
                  <div className="flex flex-col items-center text-center">
                    <span className="text-[10px] font-black tracking-tight text-white drop-shadow">
                      {slice.label}
                    </span>
                    <span className="text-[11px] font-bold text-white/90 drop-shadow">
                      {slice.sublabel}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Center Spin Hub */}
          <button
            type="button"
            disabled={spinning || (!canSpinFree && coins < 80)}
            onClick={() => handleSpin(!canSpinFree)}
            className="absolute z-20 flex h-16 w-16 cursor-pointer items-center justify-center rounded-full border-4 border-white bg-gradient-to-b from-amber-400 to-orange-500 text-xl font-black text-white shadow-xl transition hover:scale-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
            title="Крутить колесо"
          >
            ↻
          </button>
        </div>

        {/* Action Button */}
        <div className="mt-6 w-full">
          {canSpinFree ? (
            <button
              type="button"
              disabled={spinning}
              onClick={() => handleSpin(false)}
              className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-violet-600 via-purple-600 to-sky-500 py-3.5 font-display text-sm font-bold text-white shadow-lg shadow-violet-600/35 transition hover:brightness-110 active:scale-95 disabled:opacity-50"
            >
              {spinning ? "Колесо вращается..." : "Крутить бесплатно ✨"}
            </button>
          ) : (
            <button
              type="button"
              disabled={spinning || coins < 80}
              onClick={() => handleSpin(true)}
              className="w-full cursor-pointer rounded-2xl border border-amber-400/40 bg-amber-500/20 py-3.5 font-display text-sm font-bold text-amber-200 transition hover:bg-amber-500/30 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {spinning
                ? "Колесо вращается..."
                : coins >= 80
                  ? "Ещё раз за 80 🪙"
                  : "Недостаточно монет (нужно 80 🪙)"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
