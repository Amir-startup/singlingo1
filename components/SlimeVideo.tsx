"use client";

import React, { useEffect, useRef, useState } from "react";

interface SlimeVideoProps {
  /**
   * "wave": 0.0s - 2.3s (стоит на весь рост, машет рукой и приветствует)
   * "talk": 2.4s - 4.95s (крупный план, говорит ртом)
   */
  mode: "wave" | "talk";
  /** Воспроизводить ли оригинальный звук видео (если браузер разрешит после клика) */
  withVideoAudio?: boolean;
  /** Показывать ли анимацию звуковой волны, когда персонаж говорит */
  isSpeaking?: boolean;
  className?: string;
}

const SEGMENTS = {
  wave: { start: 0.0, end: 2.25 },
  talk: { start: 2.35, end: 4.9 },
} as const;

export function SlimeVideo({
  mode,
  withVideoAudio = false,
  isSpeaking = false,
  className = "",
}: SlimeVideoProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [ready, setReady] = useState(false);

  const seg = SEGMENTS[mode];

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    video.muted = !withVideoAudio;
    try {
      if (video.readyState >= 1) {
        video.currentTime = seg.start;
      }
      video.play().catch(() => {
        // Fallback if unmuted autoplay is blocked by browser
        video.muted = true;
        video.play().catch(() => {});
      });
    } catch {
      // ignore
    }
  }, [mode, seg.start, withVideoAudio]);

  const handleLoadedMetadata = () => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = seg.start;
    setReady(true);
    video.play().catch(() => {});
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.currentTime >= seg.end || video.currentTime < seg.start - 0.15) {
      video.currentTime = seg.start;
    }
  };

  return (
    <div
      className={`relative overflow-hidden rounded-3xl border border-violet-400/35 bg-[#7652b4] shadow-[0_12px_36px_rgba(139,92,246,0.4)] ${className}`}
    >
      <video
        ref={videoRef}
        src="/mascot-video.mp4"
        playsInline
        autoPlay
        muted={!withVideoAudio}
        preload="auto"
        onLoadedMetadata={handleLoadedMetadata}
        onTimeUpdate={handleTimeUpdate}
        className={`h-full w-full scale-[1.14] object-cover transition-opacity duration-300 ${
          ready ? "opacity-100" : "opacity-0"
        }`}
        style={{
          objectPosition: mode === "wave" ? "50% 42%" : "50% 35%",
        }}
      />

      {/* Soft vignette to blend edges into the purple UI */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          boxShadow: "inset 0 0 28px rgba(18, 12, 42, 0.55)",
        }}
      />

      {/* Live voice wave indicator when Slime is speaking */}
      {isSpeaking && (
        <div className="pointer-events-none absolute bottom-2.5 right-2.5 flex items-center gap-1 rounded-full border border-lime-300/50 bg-[#120d2a]/85 px-2.5 py-1 backdrop-blur-sm">
          <span className="h-2.5 w-1 animate-pulse rounded-full bg-lime-400" />
          <span className="h-3.5 w-1 animate-bounce rounded-full bg-lime-300" />
          <span className="h-2 w-1 animate-pulse rounded-full bg-lime-400" />
          <span className="ml-1 text-[10px] font-extrabold text-lime-300">
            Говорит
          </span>
        </div>
      )}
    </div>
  );
}
