"use client";

import React, { useState } from "react";
import Image from "next/image";
import { sound } from "@/lib/sound";

interface MascotPopProps {
  visible: boolean;
  mode?: "toast" | "victory";
  message: string;
  subMessage?: string;
  combo?: number;
  onDismiss?: () => void;
}

const SPARKLES = [
  { tx: "-64px", ty: "-72px", rot: "-45deg", color: "#a3e635", size: 10 },
  { tx: "68px", ty: "-66px", rot: "50deg", color: "#a855f7", size: 12 },
  { tx: "-82px", ty: "12px", rot: "-90deg", color: "#38bdf8", size: 9 },
  { tx: "80px", ty: "16px", rot: "110deg", color: "#facc15", size: 11 },
  { tx: "-32px", ty: "-96px", rot: "20deg", color: "#f472b6", size: 8 },
  { tx: "36px", ty: "-92px", rot: "-30deg", color: "#a3e635", size: 9 },
];

export function MascotPop({
  visible,
  mode = "toast",
  message,
  subMessage,
  combo = 1,
  onDismiss,
}: MascotPopProps) {
  const [booping, setBooping] = useState(false);

  if (!visible) return null;

  const handleBoop = () => {
    sound.playMascotPop();
    setBooping(true);
    window.setTimeout(() => setBooping(false), 420);
  };

  if (mode === "victory") {
    return (
      <div className="relative flex flex-col items-center justify-center py-2 select-none">
        {/* Soft aura glow */}
        <div
          className="pointer-events-none absolute h-44 w-44 rounded-full opacity-75 blur-2xl"
          style={{
            background:
              "radial-gradient(circle, rgba(163,230,53,0.45) 0%, rgba(139,92,246,0.28) 55%, transparent 75%)",
          }}
        />

        {/* Burst particles */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          {SPARKLES.map((s, i) => (
            <span
              key={i}
              className="animate-confetti absolute rounded-full"
              style={
                {
                  width: s.size,
                  height: s.size,
                  backgroundColor: s.color,
                  "--tx": s.tx,
                  "--ty": s.ty,
                  "--rot": s.rot,
                } as React.CSSProperties
              }
            />
          ))}
        </div>

        {/* Speech bubble */}
        <div className="animate-card-enter relative z-10 mb-2 rounded-2xl border border-lime-300/40 bg-[#1a153a]/95 px-4 py-2 text-center shadow-lg shadow-lime-500/15">
          <p className="text-sm font-extrabold text-lime-300">{message}</p>
          {subMessage && (
            <p className="text-xs font-semibold text-violet-200/85">{subMessage}</p>
          )}
          <div className="mx-auto -mb-3 mt-1 h-2.5 w-2.5 rotate-45 border-b border-r border-lime-300/40 bg-[#1a153a]" />
        </div>

        {/* 3D Mascot from 3rd photo */}
        <button
          type="button"
          onClick={handleBoop}
          aria-label="Нажать на Слаймика"
          className="animate-mascot-victory relative z-10 cursor-pointer focus:outline-none"
        >
          <div className={booping ? "animate-mascot-boop" : "animate-mascot-idle"}>
            <Image
              src="/mascot.png"
              alt="Маскот Слаймик"
              width={260}
              height={210}
              priority
              className="h-36 w-auto drop-shadow-[0_14px_26px_rgba(163,230,53,0.4)] transition-transform hover:scale-105"
            />
          </div>
        </button>
      </div>
    );
  }

  // Toast fly-in mode after successful question
  return (
    <div
      className="pointer-events-auto fixed bottom-20 right-4 z-50 flex items-end gap-2.5 sm:bottom-8 sm:right-8"
      role="status"
      aria-live="polite"
    >
      <div className="animate-mascot-fly relative flex flex-col items-end">
        {/* Sparkles */}
        <div className="pointer-events-none absolute right-12 top-8">
          {SPARKLES.slice(0, 4).map((s, i) => (
            <span
              key={i}
              className="animate-confetti absolute rounded-full"
              style={
                {
                  width: s.size - 2,
                  height: s.size - 2,
                  backgroundColor: s.color,
                  "--tx": s.tx,
                  "--ty": s.ty,
                  "--rot": s.rot,
                } as React.CSSProperties
              }
            />
          ))}
        </div>

        {/* Speech bubble */}
        <div
          onClick={onDismiss}
          className="mb-1.5 max-w-[230px] cursor-pointer rounded-2xl rounded-br-sm border border-lime-300/45 bg-[#1b1540]/95 px-3.5 py-2.5 shadow-xl shadow-black/50 backdrop-blur-md transition-transform hover:scale-[1.02]"
        >
          <div className="flex items-center gap-1.5">
            {combo >= 2 && (
              <span className="rounded-full bg-gradient-to-r from-lime-400 to-emerald-400 px-2 py-0.5 text-[11px] font-extrabold text-slate-950">
                ×{combo} КОМБО
              </span>
            )}
            <span className="text-xs font-extrabold text-lime-300">{message}</span>
          </div>
          {subMessage && (
            <p className="mt-0.5 text-[11px] font-semibold leading-snug text-violet-100/85">
              {subMessage}
            </p>
          )}
        </div>

        {/* Floating Mascot */}
        <button
          type="button"
          onClick={handleBoop}
          aria-label="Слаймик поздравляет"
          className="relative cursor-pointer focus:outline-none"
        >
          <div
            className="pointer-events-none absolute inset-2 rounded-full opacity-65 blur-xl"
            style={{
              background:
                "radial-gradient(circle, rgba(163,230,53,0.5) 0%, rgba(139,92,246,0.2) 70%, transparent 100%)",
            }}
          />
          <div className={booping ? "animate-mascot-boop" : "animate-mascot-idle"}>
            <Image
              src="/mascot.png"
              alt="Слаймик"
              width={260}
              height={210}
              priority
              className="relative h-24 w-auto drop-shadow-[0_10px_20px_rgba(163,230,53,0.45)] sm:h-28"
            />
          </div>
        </button>
      </div>
    </div>
  );
}
