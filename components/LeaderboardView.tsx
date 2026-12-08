"use client";

import React, { useMemo, useState } from "react";
import {
  INITIAL_LEADERBOARD_LEAGUE,
  INITIAL_LEADERBOARD_TOURNAMENTS,
  LeaderboardEntry,
} from "@/lib/quiz-data";
import { PlayerState, getLevelFromXp } from "@/lib/storage";
import { sound } from "@/lib/sound";

interface LeaderboardViewProps {
  state: PlayerState;
  remoteEntries?: LeaderboardEntry[];
  cloudConnected?: boolean;
  onEditName: (name: string) => void;
}

export function LeaderboardView({
  state,
  remoteEntries = [],
  cloudConnected = false,
  onEditName,
}: LeaderboardViewProps) {
  const [tab, setTab] = useState<"league" | "tournaments">("league");
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(state.playerName);

  const { level } = getLevelFromXp(state.xp);

  const entries = useMemo(() => {
    const base =
      tab === "league"
        ? INITIAL_LEADERBOARD_LEAGUE
        : INITIAL_LEADERBOARD_TOURNAMENTS;

    const userScore =
      tab === "league"
        ? state.xp + state.coins * 2
        : state.xp + state.totalCorrect * 45 + state.streakDays * 80;

    const userEntry: LeaderboardEntry = {
      id: "user-self",
      name: state.playerName,
      avatar: state.avatar,
      score: userScore,
      streak: state.streakDays,
      level,
      badge: level >= 4 ? "Эрудит" : "Участник",
      isUser: true,
    };

    if (tab === "league" && remoteEntries.length > 0) {
      const others = remoteEntries.filter((e) => !e.isUser);
      const merged = [...others, userEntry];
      // Дополняем демо-соперниками, если в облаке пока меньше 5 игроков
      if (merged.length < 5) {
        const seenNames = new Set(merged.map((m) => m.name));
        for (const npc of base) {
          if (!seenNames.has(npc.name)) merged.push(npc);
        }
      }
      return merged.sort((a, b) => b.score - a.score);
    }

    return [...base, userEntry].sort((a, b) => b.score - a.score);
  }, [
    tab,
    remoteEntries,
    state.xp,
    state.coins,
    state.totalCorrect,
    state.streakDays,
    state.playerName,
    state.avatar,
    level,
  ]);

  const userRank = entries.findIndex((e) => e.isUser) + 1;
  const top1 = entries[0];
  const top2 = entries[1];
  const top3 = entries[2];
  const rest = entries.slice(3);

  const saveName = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftName.trim();
    if (cleaned) {
      onEditName(cleaned.slice(0, 20));
    }
    setEditing(false);
  };

  return (
    <div className="animate-card-enter mx-auto flex w-full max-w-3xl flex-col gap-5">
      {/* Header matching Image 2 Screen 3 */}
      <div className="flex flex-col items-center rounded-3xl border border-violet-400/20 bg-gradient-to-b from-[#1e1645]/95 to-[#120e29]/95 px-5 py-6 text-center shadow-2xl">
        <div className="flex items-center gap-2">
          <span className="text-xs font-extrabold uppercase tracking-widest text-violet-300">
            Лидерборд
          </span>
          {cloudConnected && (
            <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold text-emerald-300">
              Supabase Live
            </span>
          )}
        </div>
        <h2 className="font-display mt-1 text-2xl font-extrabold text-white sm:text-3xl">
          УРОВЕНЬ {level}
        </h2>
        <p className="mt-0.5 text-xs font-semibold text-violet-200/75">
          Твоё место в рейтинге: <span className="font-extrabold text-lime-300">#{userRank}</span>
        </p>

        {/* Segmented tabs: Leadership / Tournaments */}
        <div className="mt-4 inline-flex rounded-2xl border border-white/10 bg-[#0d0a1f] p-1">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setTab("league");
            }}
            className={`cursor-pointer rounded-xl px-5 py-2 text-xs font-extrabold transition sm:text-sm ${
              tab === "league"
                ? "bg-gradient-to-r from-indigo-500 to-violet-600 text-white shadow-lg shadow-violet-600/35"
                : "text-violet-200/70 hover:text-white"
            }`}
          >
            Лидерство
          </button>
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setTab("tournaments");
            }}
            className={`cursor-pointer rounded-xl px-5 py-2 text-xs font-extrabold transition sm:text-sm ${
              tab === "tournaments"
                ? "bg-gradient-to-r from-indigo-500 to-violet-600 text-white shadow-lg shadow-violet-600/35"
                : "text-violet-200/70 hover:text-white"
            }`}
          >
            Турниры
          </button>
        </div>

        {/* Top 3 Podium (2 - 1 - 3) */}
        <div className="mt-7 grid w-full max-w-lg grid-cols-3 items-end gap-3">
          {/* Rank 2 */}
          {top2 && (
            <div className="flex flex-col items-center">
              <div
                className={`relative flex h-16 w-16 items-center justify-center rounded-full border-2 text-2xl shadow-lg sm:h-18 sm:w-18 ${
                  top2.isUser
                    ? "border-lime-400 bg-lime-400/20"
                    : "border-slate-300/60 bg-[#261f52]"
                }`}
              >
                <span>{top2.avatar}</span>
                <span className="absolute -bottom-2 flex h-6 w-6 items-center justify-center rounded-full bg-slate-200 text-xs font-black text-slate-900">
                  2
                </span>
              </div>
              <div className="mt-3 max-w-full truncate text-xs font-bold text-white sm:text-sm">
                {top2.name}
              </div>
              <div className="font-display text-sm font-extrabold text-violet-200">
                {top2.score}
              </div>
            </div>
          )}

          {/* Rank 1 (Elevated with purple glow!) */}
          {top1 && (
            <div className="-mt-4 flex flex-col items-center">
              <div className="mb-1 text-xl">👑</div>
              <div
                className={`relative flex h-20 w-20 items-center justify-center rounded-full border-4 text-3xl shadow-[0_0_30px_rgba(168,85,247,0.65)] sm:h-24 sm:w-24 ${
                  top1.isUser
                    ? "border-lime-400 bg-lime-400/20"
                    : "border-violet-400 bg-gradient-to-b from-violet-600/60 to-indigo-800/80"
                }`}
              >
                <span>{top1.avatar}</span>
                <span className="absolute -bottom-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500 text-xs font-black text-white shadow">
                  1
                </span>
              </div>
              <div className="mt-3.5 max-w-full truncate text-sm font-extrabold text-white">
                {top1.name}
              </div>
              <div className="font-display text-base font-extrabold text-amber-300">
                {top1.score}
              </div>
            </div>
          )}

          {/* Rank 3 */}
          {top3 && (
            <div className="flex flex-col items-center">
              <div
                className={`relative flex h-16 w-16 items-center justify-center rounded-full border-2 text-2xl shadow-lg sm:h-18 sm:w-18 ${
                  top3.isUser
                    ? "border-lime-400 bg-lime-400/20"
                    : "border-amber-500/60 bg-[#261f52]"
                }`}
              >
                <span>{top3.avatar}</span>
                <span className="absolute -bottom-2 flex h-6 w-6 items-center justify-center rounded-full bg-amber-400 text-xs font-black text-slate-950">
                  3
                </span>
              </div>
              <div className="mt-3 max-w-full truncate text-xs font-bold text-white sm:text-sm">
                {top3.name}
              </div>
              <div className="font-display text-sm font-extrabold text-violet-200">
                {top3.score}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Player Nickname Quick Editor */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#171336]/90 px-4 py-3">
        {editing ? (
          <form onSubmit={saveName} className="flex w-full items-center gap-2">
            <input
              type="text"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              placeholder="Твоё имя в шоу..."
              className="flex-1 rounded-xl border border-violet-400/40 bg-[#0d0a1f] px-3 py-2 text-sm font-bold text-white focus:border-violet-400 focus:outline-none"
              autoFocus
            />
            <button
              type="submit"
              className="cursor-pointer rounded-xl bg-violet-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-violet-500"
            >
              Сохранить
            </button>
          </form>
        ) : (
          <>
            <div className="flex items-center gap-2.5 text-sm">
              <span className="text-xl">{state.avatar}</span>
              <span className="font-bold text-violet-100">
                Вы выступаете как{" "}
                <span className="font-extrabold text-white">{state.playerName}</span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setDraftName(state.playerName);
                setEditing(true);
              }}
              className="cursor-pointer rounded-xl border border-violet-400/30 bg-violet-500/15 px-3 py-1.5 text-xs font-bold text-violet-200 hover:bg-violet-500/25"
            >
              Изменить имя ✏️
            </button>
          </>
        )}
      </div>

      {/* Ranked List 4+ (Image 2 Screen 3 bottom list) */}
      <div className="flex flex-col gap-2.5">
        {rest.map((player, idx) => {
          const rank = idx + 4;
          return (
            <div
              key={player.id}
              className={`flex items-center justify-between rounded-2xl border px-4 py-3 transition ${
                player.isUser
                  ? "border-lime-400/50 bg-gradient-to-r from-lime-500/15 via-[#1e1848] to-violet-600/20 shadow-lg shadow-lime-500/10"
                  : "border-white/10 bg-[#171336]/90 hover:border-violet-400/30"
              }`}
            >
              <div className="flex items-center gap-3.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-xl">
                  {player.avatar}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-extrabold text-white">
                      {player.name}
                    </span>
                    {player.isUser && (
                      <span className="rounded-full bg-lime-400 px-2 py-0.5 text-[10px] font-black text-slate-950">
                        ВЫ
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5 text-xs font-semibold text-violet-200/70">
                    <span>{player.score} очков</span>
                    <span>• 🔥 {player.streak} дн.</span>
                  </div>
                </div>
              </div>

              <div className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/5 text-xs font-extrabold text-violet-200">
                {rank}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
