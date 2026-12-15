"use client";

import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import {
  CategoryId,
  LeaderboardEntry,
  QUEST_STAGES,
  QUESTIONS,
  QUIZ_CATEGORIES,
  QuestStage,
  QuizQuestion,
  WheelSlice,
} from "@/lib/quiz-data";
import {
  getClientPlayerSnapshot,
  getClientTodayKey,
  getLevelFromXp,
  getServerPlayerSnapshot,
  getServerTodayKey,
  getTodayKey,
  subscribePlayerState,
  subscribeTodayKey,
  updatePlayerState,
} from "@/lib/storage";
import {
  fetchLeaderboardFromSupabase,
  fetchPlayerFromSupabase,
  fetchQuestionsFromSupabase,
  getSupabaseClient,
  isSupabaseConfigured,
  recordAnswerToSupabase,
  signOutSupabase,
  upsertPlayerToSupabase,
} from "@/lib/supabase";
import { sound } from "@/lib/sound";
import { slimeVoice } from "@/lib/voice";
import { AiModeModal } from "./AiModeModal";
import { SupabaseAuthGate } from "./SupabaseAuthGate";
import { MascotPop } from "./MascotPop";
import { AnswerRecordPayload, QuizArena, RoundResult } from "./QuizArena";
import { RadialMap } from "./RadialMap";
import { LeaderboardView } from "./LeaderboardView";
import { StreakView } from "./StreakView";
import { WheelModal } from "./WheelModal";

type TabId = "home" | "map" | "leaderboard" | "streak";

export function QuizApp() {
  const state = useSyncExternalStore(
    subscribePlayerState,
    getClientPlayerSnapshot,
    getServerPlayerSnapshot
  );

  const [tab, setTab] = useState<TabId>("home");
  const [activeSession, setActiveSession] = useState<{
    category: CategoryId;
    stage?: QuestStage | null;
    aiTopic?: string;
    aiQuestions?: QuizQuestion[];
  } | null>(null);

  const [wheelOpen, setWheelOpen] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [globalMascot, setGlobalMascot] = useState<{
    visible: boolean;
    key: number;
    message: string;
    subMessage: string;
  }>({ visible: false, key: 0, message: "", subMessage: "" });

  // Live Weekly Show countdown (cosmetic ticking timer for game-show feel)
  const [countdownSec, setCountdownSec] = useState(10095);

  // Supabase Auth state (стандартная аутентификация Supabase)
  const [authStatus, setAuthStatus] = useState<
    "checking" | "unauthenticated" | "authenticated"
  >(() => (isSupabaseConfigured() ? "checking" : "unauthenticated"));
  const [questionsPool, setQuestionsPool] = useState<QuizQuestion[]>(QUESTIONS);
  const [cloudLeaderboard, setCloudLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [cloudConnected, setCloudConnected] = useState(false);
  const supabaseUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    sound.enabled = state.soundEnabled;
    slimeVoice.enabled = state.soundEnabled;
    if (!state.soundEnabled) slimeVoice.stop();
  }, [state.soundEnabled]);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;

    let active = true;
    client.auth.getSession().then(({ data }) => {
      if (!active) return;
      const user = data.session?.user;
      if (user) {
        supabaseUserIdRef.current = user.id;
        const metaName = user.user_metadata?.player_name as string | undefined;
        updatePlayerState((prev) => ({
          ...prev,
          verifiedEmail: user.email ?? prev.verifiedEmail,
          playerName:
            prev.playerName === "Игрок Шоу" && (metaName || user.email)
              ? (metaName || user.email!.split("@")[0]).slice(0, 18)
              : prev.playerName,
        }));
        setAuthStatus("authenticated");
      } else {
        setAuthStatus("unauthenticated");
      }
    });

    const { data: sub } = client.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      const user = session?.user;
      if (user) {
        supabaseUserIdRef.current = user.id;
        setAuthStatus("authenticated");
      } else {
        supabaseUserIdRef.current = null;
        setAuthStatus("unauthenticated");
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (authStatus !== "authenticated") return;
    let active = true;
    async function initSupabase() {
      const { questions, fromDatabase } = await fetchQuestionsFromSupabase();
      if (!active) return;

      if (fromDatabase) {
        setQuestionsPool(questions);
        setCloudConnected(true);
      }

      const userId = supabaseUserIdRef.current;
      if (userId) {
        setCloudConnected(true);

        const cloudProfile = await fetchPlayerFromSupabase(userId);
        if (!active) return;

        if (cloudProfile) {
          updatePlayerState((prev) => ({
            ...prev,
            ...cloudProfile,
            xp: Math.max(prev.xp, cloudProfile.xp ?? prev.xp),
            coins: Math.max(prev.coins, cloudProfile.coins ?? prev.coins),
            gems: Math.max(prev.gems, cloudProfile.gems ?? prev.gems),
            streakDays: Math.max(
              prev.streakDays,
              cloudProfile.streakDays ?? prev.streakDays
            ),
            totalCorrect: Math.max(
              prev.totalCorrect,
              cloudProfile.totalCorrect ?? prev.totalCorrect
            ),
            totalAnswered: Math.max(
              prev.totalAnswered,
              cloudProfile.totalAnswered ?? prev.totalAnswered
            ),
          }));
        } else {
          await upsertPlayerToSupabase(userId, getClientPlayerSnapshot());
        }

        const lb = await fetchLeaderboardFromSupabase(userId);
        if (active && lb.length > 0) {
          setCloudLeaderboard(lb);
        }
      }
    }

    initSupabase();
    return () => {
      active = false;
    };
  }, [authStatus]);

  // Синхронизируем обновления профиля в Supabase при каждом изменении состояния
  useEffect(() => {
    const uid = supabaseUserIdRef.current;
    if (!uid) return;
    const timer = window.setTimeout(() => {
      upsertPlayerToSupabase(uid, state).then(() => {
        fetchLeaderboardFromSupabase(uid).then((lb) => {
          if (lb.length > 0) setCloudLeaderboard(lb);
        });
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [state]);

  const handleRecordAnswer = useCallback((payload: AnswerRecordPayload) => {
    const uid = supabaseUserIdRef.current;
    if (!uid) return;
    recordAnswerToSupabase({
      userId: uid,
      question: payload.question,
      selectedOptionIndex: payload.selectedOptionIndex,
      isCorrect: payload.isCorrect,
      timeLeftSec: payload.timeLeftSec,
      xpEarned: payload.xpEarned,
    });
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      setCountdownSec((s) => (s > 0 ? s - 1 : 10800));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const formatCountdown = (total: number) => {
    const h = String(Math.floor(total / 3600)).padStart(2, "0");
    const m = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
    const s = String(total % 60).padStart(2, "0");
    return `${h}:${m}:${s}`;
  };

  const triggerGlobalMascot = useCallback((message: string, subMessage: string) => {
    setGlobalMascot((prev) => ({
      visible: true,
      key: prev.key + 1,
      message,
      subMessage,
    }));
    window.setTimeout(() => {
      setGlobalMascot((prev) => ({ ...prev, visible: false }));
    }, 3400);
  }, []);

  const handleSpendCoins = useCallback(
    (amount: number) => {
      if (state.coins < amount) return false;
      updatePlayerState((prev) => ({ ...prev, coins: prev.coins - amount }));
      return true;
    },
    [state.coins]
  );

  const handleFinishRound = useCallback(
    (res: RoundResult) => {
      const todayKey = getTodayKey();
      updatePlayerState((prev) => {
        const pct = Math.round((res.correctCount / res.totalQuestions) * 100);
        const stars = pct >= 85 ? 3 : pct >= 60 ? 2 : pct >= 35 ? 1 : 0;

        // Streak XP bonus
        const streakMult = 1 + Math.min(0.5, prev.streakDays * 0.05);
        const boostedXp = Math.round(res.earnedXp * streakMult);

        const nextStages = { ...prev.completedStages };
        let nextStageId = prev.currentStageId;
        if (res.stageId && stars > 0) {
          nextStages[res.stageId] = Math.max(nextStages[res.stageId] ?? 0, stars);
          if (res.stageId >= prev.currentStageId) {
            nextStageId = Math.min(QUEST_STAGES.length, res.stageId + 1);
          }
        }

        const nextCatStats = { ...prev.categoryStats };
        (
          Object.keys(res.categoryBreakdown) as Array<
            Exclude<CategoryId, "blitz" | "ai">
          >
        ).forEach((cat) => {
          const delta = res.categoryBreakdown[cat];
          nextCatStats[cat] = {
            correct: (nextCatStats[cat]?.correct ?? 0) + delta.correct,
            answered: (nextCatStats[cat]?.answered ?? 0) + delta.answered,
          };
        });

        // Auto check-in streak if not yet claimed today
        let streakDays = prev.streakDays;
        let lastCheckInDate = prev.lastCheckInDate;
        let weekDaysClaimed = prev.weekDaysClaimed;
        if (prev.lastCheckInDate !== todayKey) {
          streakDays += 1;
          lastCheckInDate = todayKey;
          const dayIdx = (new Date().getDay() + 6) % 7;
          if (!weekDaysClaimed.includes(dayIdx)) {
            weekDaysClaimed = [...weekDaysClaimed, dayIdx];
          }
        }

        return {
          ...prev,
          xp: prev.xp + boostedXp,
          coins: prev.coins + res.earnedCoins,
          gems: prev.gems + res.earnedGems,
          streakDays,
          lastCheckInDate,
          weekDaysClaimed,
          completedStages: nextStages,
          currentStageId: nextStageId,
          totalCorrect: prev.totalCorrect + res.correctCount,
          totalAnswered: prev.totalAnswered + res.totalQuestions,
          bestCombo: Math.max(prev.bestCombo, res.bestComboInRound),
          roundsCompleted: prev.roundsCompleted + 1,
          categoryStats: nextCatStats,
        };
      });
    },
    []
  );

  const handleClaimDailyStreak = () => {
    const todayKey = getTodayKey();
    if (state.lastCheckInDate === todayKey) return;
    const dayIdx = (new Date().getDay() + 6) % 7;

    updatePlayerState((prev) => ({
      ...prev,
      streakDays: prev.streakDays + 1,
      coins: prev.coins + 50,
      xp: prev.xp + 100,
      lastCheckInDate: todayKey,
      weekDaysClaimed: prev.weekDaysClaimed.includes(dayIdx)
        ? prev.weekDaysClaimed
        : [...prev.weekDaysClaimed, dayIdx],
    }));

    sound.playMascotPop();
    triggerGlobalMascot(
      "Стрик продлён! 🔥",
      "+50 монет и +100 XP начислено"
    );
  };

  const handleBuyShield = () => {
    if (state.gems < 1) return;
    updatePlayerState((prev) => ({
      ...prev,
      gems: prev.gems - 1,
      streakShields: prev.streakShields + 1,
    }));
    triggerGlobalMascot("Щит стрика куплен!", "Твоя серия под надёжной защитой 🛡️");
  };

  const handleClaimWheelPrize = (slice: WheelSlice, usedCoins: boolean) => {
    const todayKey = getTodayKey();
    updatePlayerState((prev) => {
      const baseCoins = usedCoins ? prev.coins - 80 : prev.coins;
      return {
        ...prev,
        coins:
          slice.rewardType === "coins" ? baseCoins + slice.amount : baseCoins,
        gems: slice.rewardType === "gems" ? prev.gems + slice.amount : prev.gems,
        xp: slice.rewardType === "xp" ? prev.xp + slice.amount : prev.xp,
        streakShields:
          slice.rewardType === "shield"
            ? prev.streakShields + slice.amount
            : prev.streakShields,
        lastWheelSpinDate: todayKey,
      };
    });
  };

  const toggleSound = () => {
    updatePlayerState((prev) => {
      const next = !prev.soundEnabled;
      sound.enabled = next;
      slimeVoice.enabled = next;
      if (!next) slimeVoice.stop();
      if (next) sound.playClick();
      return { ...prev, soundEnabled: next };
    });
  };

  const handleLogout = async () => {
    sound.playClick();
    await signOutSupabase();
    supabaseUserIdRef.current = null;
    updatePlayerState((prev) => ({ ...prev, verifiedEmail: null }));
    setActiveSession(null);
    setAuthStatus("unauthenticated");
  };

  const { level, percent: levelPct } = getLevelFromXp(state.xp);
  const todayKey = useSyncExternalStore(
    subscribeTodayKey,
    getClientTodayKey,
    getServerTodayKey
  );
  const canSpinFree = Boolean(todayKey) && state.lastWheelSpinDate !== todayKey;
  const claimedStreakToday = Boolean(todayKey) && state.lastCheckInDate === todayKey;

  if (authStatus === "checking") {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4 text-center">
        <Image
          src="/mascot.png"
          alt="Слаймик"
          width={260}
          height={210}
          priority
          className="animate-mascot-idle h-24 w-auto drop-shadow-[0_12px_24px_rgba(163,230,53,0.4)]"
        />
        <div className="font-display text-lg font-extrabold text-white">
          LUMINA <span className="text-lime-300">QUIZ</span>
        </div>
        <p className="text-xs font-semibold text-violet-200/75">
          Проверяем авторизацию Supabase...
        </p>
      </div>
    );
  }

  if (authStatus === "unauthenticated") {
    return (
      <SupabaseAuthGate
        onAuthenticated={(user) => {
          supabaseUserIdRef.current = user.id;
          updatePlayerState((prev) => ({
            ...prev,
            verifiedEmail: user.email,
            playerName:
              prev.playerName === "Игрок Шоу" && (user.name || user.email)
                ? (user.name || user.email!.split("@")[0]).slice(0, 18)
                : prev.playerName,
          }));
          setAuthStatus("authenticated");
        }}
      />
    );
  }

  return (
    <div className="relative flex min-h-dvh flex-col pb-24 sm:pb-10">
      {/* Decorative soft ambient blobs (pure CSS radial gradients, zero perf cost) */}
      <div
        className="pointer-events-none fixed left-[-12%] top-[-10%] h-[420px] w-[420px] rounded-full opacity-35 blur-3xl"
        style={{ background: "radial-gradient(circle, #7c3aed 0%, transparent 70%)" }}
      />
      <div
        className="pointer-events-none fixed bottom-[-12%] right-[-10%] h-[420px] w-[420px] rounded-full opacity-30 blur-3xl"
        style={{ background: "radial-gradient(circle, #0ea5e9 0%, transparent 70%)" }}
      />

      {/* Top Persistent HUD Header */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0f0c24]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Logo + Mascot */}
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setActiveSession(null);
              setTab("home");
            }}
            className="flex cursor-pointer items-center gap-2.5 text-left transition hover:opacity-90"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-lime-400/35 bg-gradient-to-br from-violet-600/40 to-lime-400/20 p-1 shadow-md shadow-violet-950/50">
              <Image
                src="/mascot.png"
                alt="Логотип Слаймик"
                width={260}
                height={210}
                className="h-7 w-auto"
              />
            </div>
            <div>
              <div className="font-display text-base font-extrabold tracking-tight text-white sm:text-lg">
                LUMINA <span className="text-lime-300">QUIZ</span>
              </div>
              <div className="hidden items-center gap-2 text-[11px] font-semibold text-violet-300/80 sm:flex">
                <span>Живое квиз-шоу • Уровень {level} ({levelPct}%)</span>
                {cloudConnected && (
                  <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold text-emerald-300">
                    Supabase ✓
                  </span>
                )}
              </div>
            </div>
          </button>

          {/* Desktop Navigation Pills */}
          {!activeSession && (
            <nav className="hidden items-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.04] p-1 md:flex">
              {(
                [
                  { id: "home", label: "🎙️ Шоу" },
                  { id: "map", label: "🗺️ Карта пути" },
                  { id: "leaderboard", label: "🏆 Лидерборд" },
                  { id: "streak", label: "🔥 Стрик" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    sound.playClick();
                    setTab(item.id);
                  }}
                  className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                    tab === item.id
                      ? "bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md shadow-violet-600/30"
                      : "text-violet-200/75 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>
          )}

          {/* Currency & Streak Pills */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                setActiveSession(null);
                setTab("streak");
              }}
              className="flex cursor-pointer items-center gap-1 rounded-full border border-orange-400/35 bg-orange-500/15 px-2.5 py-1 text-xs font-extrabold text-orange-300 transition hover:bg-orange-500/25"
              title="Стрик дней"
            >
              <span>🔥</span>
              <span>{state.streakDays}</span>
            </button>

            <div
              className="flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/15 px-2.5 py-1 text-xs font-extrabold text-amber-300"
              title="Монеты"
            >
              <span>🪙</span>
              <span>{state.coins}</span>
            </div>

            <button
              type="button"
              onClick={() => {
                sound.playClick();
                setWheelOpen(true);
              }}
              className="relative flex cursor-pointer items-center gap-1 rounded-full border border-sky-400/35 bg-sky-500/15 px-2.5 py-1 text-xs font-extrabold text-sky-300 transition hover:bg-sky-500/25"
              title="Синие кристаллы / Колесо удачи"
            >
              <span>💎</span>
              <span>{state.gems}</span>
              {canSpinFree && (
                <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-lime-400 ring-2 ring-[#0f0c24]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                sound.playClick();
                setAiModalOpen(true);
              }}
              className="flex cursor-pointer items-center gap-1 rounded-full border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1 text-xs font-extrabold text-cyan-300 transition hover:bg-cyan-500/25"
              title="AI-режим: сгенерировать свой квиз"
            >
              <span>🤖</span>
              <span className="hidden sm:inline">AI</span>
            </button>

            <button
              type="button"
              onClick={toggleSound}
              aria-label={state.soundEnabled ? "Выключить звук" : "Включить звук"}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-white/5 text-sm transition hover:bg-white/15"
            >
              {state.soundEnabled ? "🔊" : "🔇"}
            </button>

            <button
              type="button"
              onClick={handleLogout}
              title={
                state.verifiedEmail
                  ? `Выйти (${state.verifiedEmail})`
                  : "Выйти из аккаунта"
              }
              className="flex cursor-pointer items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-bold text-violet-200 transition hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-200"
            >
              {state.verifiedEmail && (
                <span className="hidden max-w-[110px] truncate text-lime-300 lg:inline">
                  {state.verifiedEmail}
                </span>
              )}
              <span>Выйти</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="relative z-10 mx-auto w-full max-w-6xl flex-1 px-4 pt-5 sm:px-6 sm:pt-7">
        {activeSession ? (
          <QuizArena
            category={activeSession.category}
            aiTopic={activeSession.aiTopic}
            stage={activeSession.stage}
            questionsPool={
              activeSession.category === "ai" && activeSession.aiQuestions
                ? activeSession.aiQuestions
                : questionsPool
            }
            playerCoins={state.coins}
            onSpendCoins={handleSpendCoins}
            onRecordAnswer={handleRecordAnswer}
            onFinish={handleFinishRound}
            onExit={() => setActiveSession(null)}
          />
        ) : tab === "map" ? (
          <RadialMap
            state={state}
            onStartStage={(stage) =>
              setActiveSession({ category: stage.category, stage })
            }
            onOpenWheel={() => setWheelOpen(true)}
          />
        ) : tab === "leaderboard" ? (
          <LeaderboardView
            state={state}
            remoteEntries={cloudLeaderboard}
            cloudConnected={cloudConnected}
            onEditName={(playerName) =>
              updatePlayerState((prev) => ({ ...prev, playerName }))
            }
          />
        ) : tab === "streak" ? (
          <StreakView
            state={state}
            onClaimDailyStreak={handleClaimDailyStreak}
            onBuyShield={handleBuyShield}
            onOpenWheel={() => setWheelOpen(true)}
          />
        ) : (
          /* HOME / QUIZ SHOW LOBBY (Image 2 Screen 1 inspired!) */
          <div className="animate-card-enter flex flex-col gap-6">
            {/* Top Row: Weekly Challenge Pastel Banner + Live Quiz Card */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Pastel Gradient WEEKLY CHALLENGE Banner (Image 2 Screen 1) */}
              <div className="relative flex flex-col justify-between overflow-hidden rounded-3xl bg-gradient-to-br from-[#a7f3d0] via-[#c4b5fd] to-[#a855f7] p-6 text-slate-950 shadow-2xl lg:col-span-5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-950/85 px-3 py-1 text-xs font-extrabold text-white">
                    ⏱ {formatCountdown(countdownSec)}
                  </span>
                  <span className="rounded-full bg-white/65 px-3 py-1 text-xs font-extrabold text-slate-900">
                    СЕЗОН №1
                  </span>
                </div>

                <div className="my-5 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-extrabold uppercase tracking-widest text-slate-800/80">
                      ✨ Еженедельный вызов
                    </div>
                    <h1 className="font-display mt-1 text-2xl font-black uppercase leading-tight tracking-tight text-slate-950 sm:text-3xl">
                      НЕДЕЛЬНОЕ
                      <br />
                      КВИЗ-ШОУ
                    </h1>
                    <p className="mt-2 max-w-[260px] text-xs font-bold text-slate-900/80 sm:text-sm">
                      Реальные факты без риторики: от школьной физики до психологии и чёрных дыр!
                    </p>
                  </div>
                  <Image
                    src="/mascot.png"
                    alt="Слаймик"
                    width={260}
                    height={210}
                    priority
                    className="animate-mascot-idle h-24 w-auto shrink-0 drop-shadow-[0_10px_18px_rgba(15,23,42,0.35)] sm:h-28"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      sound.playClick();
                      setWheelOpen(true);
                    }}
                    className="cursor-pointer rounded-2xl bg-slate-950 px-4 py-2.5 text-xs font-extrabold text-white shadow-lg transition hover:scale-[1.03] active:scale-95"
                  >
                    🎁 Подарок дня {canSpinFree ? "(Готов!)" : ""}
                  </button>
                  <button
                    type="button"
                    onClick={handleClaimDailyStreak}
                    disabled={claimedStreakToday}
                    className="cursor-pointer rounded-2xl bg-white/80 px-4 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-white disabled:cursor-default disabled:opacity-65"
                  >
                    {claimedStreakToday ? "🔥 Стрик отмечен" : "🔥 Забрать стрик +50🪙"}
                  </button>
                </div>
              </div>

              {/* Live Quiz Main Stage Card (Image 2 Screen 1) */}
              <div className="flex flex-col justify-between rounded-3xl border border-violet-400/25 bg-gradient-to-br from-[#1d1742]/95 via-[#171333]/95 to-[#120e29]/95 p-6 shadow-2xl lg:col-span-7">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-lg font-extrabold text-white sm:text-xl">
                      Живой Эфир — Блиц-Шоу
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-xs font-extrabold text-emerald-300">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                      LIVE
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm text-violet-200/80">
                    8 динамичных вопросов по всем наукам, таймер 22с, подсказки, комбо-множитель и вылет Слаймика после удачных ответов!
                  </p>

                  {/* Stats row matching Image 2 Screen 1 */}
                  <div className="mt-5 grid grid-cols-3 gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                    <div>
                      <div className="text-[11px] font-bold text-violet-300/75">
                        Приз раунда
                      </div>
                      <div className="font-display mt-0.5 text-lg font-extrabold text-amber-300 sm:text-xl">
                        180 🪙 + 💎
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-bold text-violet-300/75">
                        Уровень
                      </div>
                      <div className="font-display mt-0.5 text-lg font-extrabold text-white sm:text-xl">
                        LVL {level}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-bold text-violet-300/75">
                        Вход
                      </div>
                      <div className="font-display mt-0.5 text-lg font-extrabold text-lime-300 sm:text-xl">
                        Бесплатно
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-2 text-xs font-bold text-violet-200/75">
                    <span className="flex -space-x-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#171333] bg-violet-600 text-xs">
                        🦊
                      </span>
                      <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#171333] bg-sky-600 text-xs">
                        🚀
                      </span>
                      <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#171333] bg-emerald-600 text-xs">
                        🦉
                      </span>
                    </span>
                    <span>350+ игроков сейчас в эфире</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        sound.playClick();
                        setAiModalOpen(true);
                      }}
                      className="cursor-pointer rounded-2xl border border-cyan-400/45 bg-cyan-500/20 px-5 py-3.5 font-display text-sm font-bold text-cyan-200 transition hover:bg-cyan-500/30 active:scale-95"
                    >
                      🤖 AI-Квиз по теме
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        sound.playClick();
                        setActiveSession({ category: "blitz", stage: null });
                      }}
                      className="cursor-pointer rounded-2xl bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 px-6 py-3.5 font-display text-sm font-bold text-white shadow-lg shadow-violet-600/40 transition hover:scale-[1.03] hover:brightness-110 active:scale-95"
                    >
                      Начать шоу сейчас ⚡
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Today Quizzes Grid (Image 2 Screen 1 bottom grid) */}
            <div>
              <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-xl font-extrabold text-white">
                    Квизы дня по темам
                  </h2>
                  <p className="text-xs font-semibold text-violet-200/75">
                    Выбирай любое направление — все вопросы с чёткими ответами и объяснениями
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    sound.playClick();
                    setTab("map");
                  }}
                  className="cursor-pointer rounded-xl border border-violet-400/30 bg-violet-500/15 px-3.5 py-2 text-xs font-extrabold text-violet-200 transition hover:bg-violet-500/25"
                >
                  Открыть карту этапов →
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {QUIZ_CATEGORIES.map((cat) => (
                  <div
                    key={cat.id}
                    className="group flex flex-col justify-between rounded-3xl border border-white/10 bg-[#171336]/95 p-5 shadow-lg transition-all duration-200 hover:-translate-y-0.5 hover:border-violet-400/45 hover:shadow-violet-950/60"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div
                          className={`flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br ${cat.gradient} text-2xl shadow-md`}
                        >
                          {cat.icon}
                        </div>
                        <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-violet-200">
                          {cat.badge}
                        </span>
                      </div>

                      <h3 className="font-display mt-3.5 text-lg font-bold text-white">
                        {cat.title}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-violet-200/75">
                        {cat.subtitle}
                      </p>
                    </div>

                    <div className="mt-5 flex items-center justify-between gap-3 border-t border-white/10 pt-3.5">
                      <div className="text-xs font-bold text-amber-300">
                        {cat.questionCount} вопр. • {cat.entryText}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          sound.playClick();
                          setActiveSession({ category: cat.id, stage: null });
                        }}
                        className="cursor-pointer rounded-xl border border-emerald-400/40 bg-emerald-500/20 px-4 py-2 text-xs font-extrabold text-emerald-300 transition hover:bg-emerald-500 hover:text-slate-950 active:scale-95"
                      >
                        Участвовать
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar (Image 2 Screen 1 style) */}
      {!activeSession && (
        <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-white/10 bg-[#100d24]/95 px-2 py-2 backdrop-blur-md md:hidden">
          <div className="mx-auto grid max-w-md grid-cols-4 gap-1">
            {(
              [
                { id: "home", icon: "🎙️", label: "Шоу" },
                { id: "map", icon: "🗺️", label: "Карта" },
                { id: "leaderboard", icon: "🏆", label: "Топ" },
                { id: "streak", icon: "🔥", label: "Стрик" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  sound.playClick();
                  setTab(item.id);
                }}
                className={`flex cursor-pointer flex-col items-center rounded-xl py-1.5 text-[11px] font-extrabold transition ${
                  tab === item.id
                    ? "bg-violet-600/30 text-white"
                    : "text-violet-300/70"
                }`}
              >
                <span className="text-base">{item.icon}</span>
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </nav>
      )}

      {/* AI Mode Generator Modal */}
      <AiModeModal
        open={aiModalOpen}
        onClose={() => setAiModalOpen(false)}
        onStartAiRound={(aiTopic, aiQuestions) => {
          setAiModalOpen(false);
          setActiveSession({
            category: "ai",
            aiTopic,
            aiQuestions,
            stage: null,
          });
        }}
      />

      {/* Daily Gift Wheel Modal */}
      <WheelModal
        open={wheelOpen}
        canSpinFree={canSpinFree}
        coins={state.coins}
        onClose={() => setWheelOpen(false)}
        onClaimPrize={handleClaimWheelPrize}
      />

      {/* Global Mascot Pop for Streak/Shield events */}
      <MascotPop
        key={globalMascot.key}
        visible={globalMascot.visible}
        mode="toast"
        message={globalMascot.message}
        subMessage={globalMascot.subMessage}
        combo={2}
        onDismiss={() =>
          setGlobalMascot((prev) => ({ ...prev, visible: false }))
        }
      />
    </div>
  );
}
