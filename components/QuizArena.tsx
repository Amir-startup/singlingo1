"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import {
  CategoryId,
  QUIZ_CATEGORIES,
  QuestStage,
  QuizQuestion,
  pickRoundQuestions,
} from "@/lib/quiz-data";
import { sound } from "@/lib/sound";
import { slimeVoice } from "@/lib/voice";
import { explainAnswerWithAi, hasConfiguredAiKey } from "@/lib/ai";
import { MascotPop } from "./MascotPop";
import { SlimeVideo } from "./SlimeVideo";

export interface RoundResult {
  category: CategoryId;
  stageId?: number;
  correctCount: number;
  totalQuestions: number;
  earnedXp: number;
  earnedCoins: number;
  earnedGems: number;
  bestComboInRound: number;
  categoryBreakdown: Record<
    Exclude<CategoryId, "blitz" | "ai">,
    { correct: number; answered: number }
  >;
}

export interface AnswerRecordPayload {
  question: QuizQuestion;
  selectedOptionIndex: number | null;
  isCorrect: boolean;
  timeLeftSec: number;
  xpEarned: number;
}

interface QuizArenaProps {
  category: CategoryId;
  aiTopic?: string;
  stage?: QuestStage | null;
  questionsPool?: QuizQuestion[];
  playerCoins: number;
  onSpendCoins: (amount: number) => boolean;
  onRecordAnswer?: (payload: AnswerRecordPayload) => void;
  onFinish: (result: RoundResult) => void;
  onExit: () => void;
}

const QUESTION_SECONDS = 22;

const CHEER_LINES = [
  "Блестяще! Прямо в цель!",
  "Вот это эрудиция!",
  "Мозг на турбо-режиме!",
  "Шоу гордится тобой!",
  "Чистая победа разума!",
  "Слаймик в восторге!",
];

export function QuizArena({
  category,
  aiTopic,
  stage,
  questionsPool,
  playerCoins,
  onSpendCoins,
  onRecordAnswer,
  onFinish,
  onExit,
}: QuizArenaProps) {
  const catMeta =
    category === "ai"
      ? {
          id: "ai" as const,
          title: aiTopic ? `AI-Квиз: ${aiTopic}` : "AI-Квиз",
          icon: "🤖",
          rewardCoins: 170,
        }
      : (QUIZ_CATEGORIES.find((c) => c.id === category) ?? QUIZ_CATEGORIES[0]);

  const [questions] = useState<QuizQuestion[]>(() =>
    category === "ai" && questionsPool && questionsPool.length > 0
      ? questionsPool
      : pickRoundQuestions(category, category === "blitz" ? 8 : 7, questionsPool)
  );
  const [index, setIndex] = useState(0);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const [timeLeft, setTimeLeft] = useState(QUESTION_SECONDS);
  const timeLeftRef = useRef(QUESTION_SECONDS);

  // Scoring & combo
  const [combo, setCombo] = useState(0);
  const [bestCombo, setBestCombo] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [earnedXp, setEarnedXp] = useState(0);
  const [earnedCoins, setEarnedCoins] = useState(0);

  // Breakdown per category for radar chart
  const breakdownRef = useRef<
    Record<Exclude<CategoryId, "blitz">, { correct: number; answered: number }>
  >({
    school: { correct: 0, answered: 0 },
    space: { correct: 0, answered: 0 },
    philosophy: { correct: 0, answered: 0 },
    psychology: { correct: 0, answered: 0 },
    world: { correct: 0, answered: 0 },
    ai: { correct: 0, answered: 0 },
  });

  // AI Explanation state per question
  const [aiExplanation, setAiExplanation] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [followUpText, setFollowUpText] = useState("");
  const [slimeSpeaking, setSlimeSpeaking] = useState(false);

  useEffect(() => {
    return () => {
      slimeVoice.stop();
    };
  }, []);

  // Lifelines / Actions
  const [eliminatedIndices, setEliminatedIndices] = useState<number[]>([]);
  const [showHint, setShowHint] = useState(false);
  const [shieldActive, setShieldActive] = useState(false);
  const [usedFifty, setUsedFifty] = useState(false);
  const [usedHintFree, setUsedHintFree] = useState(false);
  const [usedTimeFree, setUsedTimeFree] = useState(false);
  const [usedShieldFree, setUsedShieldFree] = useState(false);

  // Mascot fly-in state
  const [mascotVisible, setMascotVisible] = useState(false);
  const [mascotKey, setMascotKey] = useState(0);
  const [mascotMsg, setMascotMsg] = useState("Супер!");
  const [mascotSub, setMascotSub] = useState("+100 XP");

  // Summary screen state
  const [finishedResult, setFinishedResult] = useState<RoundResult | null>(null);

  const currentQ = questions[index];
  const isAnswered = selectedIdx !== null || timedOut;

  // Countdown timer
  useEffect(() => {
    if (isAnswered || finishedResult || !currentQ) return;
    timeLeftRef.current = QUESTION_SECONDS;
    const id = window.setInterval(() => {
      const next = timeLeftRef.current - 1;
      timeLeftRef.current = next;
      if (next <= 0) {
        window.clearInterval(id);
        setTimeLeft(0);
        setTimedOut(true);
        sound.playWrong();
        breakdownRef.current[currentQ.category].answered += 1;
        if (!shieldActive) {
          setCombo(0);
        } else {
          setShieldActive(false);
        }
        setMascotVisible(false);
        onRecordAnswer?.({
          question: currentQ,
          selectedOptionIndex: null,
          isCorrect: false,
          timeLeftSec: 0,
          xpEarned: 0,
        });
      } else {
        setTimeLeft(next);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [index, isAnswered, finishedResult, currentQ, shieldActive, onRecordAnswer]);

  const handleSelectOption = useCallback(
    (optIdx: number) => {
      if (isAnswered || !currentQ || eliminatedIndices.includes(optIdx)) return;

      setSelectedIdx(optIdx);
      const isCorrect = optIdx === currentQ.correctIndex;
      const b = breakdownRef.current[currentQ.category];
      b.answered += 1;
      let earnedThisQuestion = 0;

      if (isCorrect) {
        b.correct += 1;
        const nextCombo = combo + 1;
        setCombo(nextCombo);
        setBestCombo((prev) => Math.max(prev, nextCombo));
        setCorrectCount((prev) => prev + 1);

        const speedBonus = timeLeft >= 14 ? 25 : timeLeft >= 8 ? 10 : 0;
        const comboBonus = Math.min(nextCombo - 1, 4) * 20;
        const qXp = currentQ.xp + speedBonus + comboBonus;
        earnedThisQuestion = qXp;
        const qCoins = 18 + Math.min(nextCombo, 4) * 5;

        setEarnedXp((prev) => prev + qXp);
        setEarnedCoins((prev) => prev + qCoins);

        sound.playCorrect(nextCombo);
        window.setTimeout(() => sound.playMascotPop(), 120);

        const line = CHEER_LINES[(index + nextCombo) % CHEER_LINES.length];
        setMascotMsg(line);
        setMascotSub(`+${qXp} XP • +${qCoins} монет`);
        setMascotKey((k) => k + 1);
        setMascotVisible(true);
      } else {
        sound.playWrong();
        if (shieldActive) {
          setShieldActive(false);
          setMascotMsg("Щит спас серию!");
          setMascotSub("Комбо сохранено 🛡️");
          setMascotKey((k) => k + 1);
          setMascotVisible(true);
        } else {
          setCombo(0);
          setMascotVisible(false);
        }
      }

      onRecordAnswer?.({
        question: currentQ,
        selectedOptionIndex: optIdx,
        isCorrect,
        timeLeftSec: timeLeft,
        xpEarned: earnedThisQuestion,
      });
    },
    [isAnswered, currentQ, eliminatedIndices, combo, timeLeft, index, shieldActive, onRecordAnswer]
  );

  const handleNext = useCallback(() => {
    sound.playClick();
    slimeVoice.stop();
    setSlimeSpeaking(false);
    setMascotVisible(false);

    if (index + 1 >= questions.length) {
      const bonusCoins = stage ? stage.rewardCoins : Math.round(catMeta.rewardCoins * 0.6);
      const totalCoins = earnedCoins + (correctCount >= Math.ceil(questions.length / 2) ? bonusCoins : 20);
      const totalXp = earnedXp + (stage ? Math.round(stage.rewardXp * (correctCount / questions.length)) : 60);
      const earnedGems = correctCount >= questions.length - 1 ? 2 : correctCount >= Math.ceil(questions.length * 0.6) ? 1 : 0;

      const res: RoundResult = {
        category,
        stageId: stage?.id,
        correctCount,
        totalQuestions: questions.length,
        earnedXp: totalXp,
        earnedCoins: totalCoins,
        earnedGems,
        bestComboInRound: bestCombo,
        categoryBreakdown: { ...breakdownRef.current },
      };
      sound.playVictory();
      setFinishedResult(res);
      onFinish(res);
      return;
    }

    setIndex((i) => i + 1);
    setSelectedIdx(null);
    setTimedOut(false);
    setTimeLeft(QUESTION_SECONDS);
    setEliminatedIndices([]);
    setShowHint(false);
    setAiExplanation(null);
    setAiError(null);
    setFollowUpText("");
  }, [
    index,
    questions.length,
    stage,
    catMeta.rewardCoins,
    earnedCoins,
    correctCount,
    earnedXp,
    category,
    bestCombo,
    onFinish,
  ]);

  // Action 1: 50/50
  const triggerFifty = () => {
    if (isAnswered || !currentQ || eliminatedIndices.length > 0) return;
    if (usedFifty) {
      if (!onSpendCoins(30)) return;
    } else {
      setUsedFifty(true);
    }
    sound.playClick();
    const wrong = [0, 1, 2, 3].filter((i) => i !== currentQ.correctIndex);
    // shuffle wrong and take 2
    for (let i = wrong.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [wrong[i], wrong[j]] = [wrong[j], wrong[i]];
    }
    setEliminatedIndices(wrong.slice(0, 2));
  };

  // Action 2: Mascot Hint
  const triggerHint = () => {
    if (isAnswered || !currentQ || showHint) return;
    if (usedHintFree) {
      if (!onSpendCoins(25)) return;
    } else {
      setUsedHintFree(true);
    }
    sound.playMascotPop();
    setShowHint(true);
  };

  // Action 3: +15 seconds
  const triggerExtraTime = () => {
    if (isAnswered) return;
    if (usedTimeFree) {
      if (!onSpendCoins(20)) return;
    } else {
      setUsedTimeFree(true);
    }
    sound.playClick();
    const boosted = Math.min(35, timeLeftRef.current + 15);
    timeLeftRef.current = boosted;
    setTimeLeft(boosted);
  };

  const speakTextWithSlime = (text: string) => {
    if (slimeSpeaking) {
      slimeVoice.stop();
      setSlimeSpeaking(false);
      return;
    }
    slimeVoice.speak(text, {
      onStart: () => setSlimeSpeaking(true),
      onEnd: () => setSlimeSpeaking(false),
    });
  };

  const handleAskAiExplain = async (followUp?: string) => {
    if (!currentQ || aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    sound.playClick();
    try {
      const reply = await explainAnswerWithAi({
        question: currentQ,
        selectedOptionIndex: selectedIdx,
        followUpQuestion: followUp,
      });
      setAiExplanation(reply);
      slimeVoice.speak(reply, {
        onStart: () => setSlimeSpeaking(true),
        onEnd: () => setSlimeSpeaking(false),
      });
      if (followUp) setFollowUpText("");
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : "Не удалось получить разбор от AI."
      );
    } finally {
      setAiLoading(false);
    }
  };

  // Action 4: Streak Shield
  const triggerShield = () => {
    if (isAnswered || shieldActive) return;
    if (usedShieldFree) {
      if (!onSpendCoins(35)) return;
    } else {
      setUsedShieldFree(true);
    }
    sound.playClick();
    setShieldActive(true);
  };

  const difficultyLabel = useMemo(() => {
    if (!currentQ) return "";
    if (currentQ.difficulty === "easy") return "Базовый";
    if (currentQ.difficulty === "medium") return "Средний";
    return "Сложный";
  }, [currentQ]);

  // Victory / End of Round Screen with centered Mascot Pop-in!
  if (finishedResult) {
    const pct = Math.round(
      (finishedResult.correctCount / finishedResult.totalQuestions) * 100
    );
    const stars = pct >= 85 ? 3 : pct >= 60 ? 2 : pct >= 35 ? 1 : 0;

    return (
      <div className="animate-card-enter mx-auto flex w-full max-w-2xl flex-col items-center rounded-3xl border border-violet-400/30 bg-gradient-to-b from-[#231952]/95 via-[#171236]/95 to-[#100d26]/95 p-6 text-center shadow-2xl sm:p-8">
        <div className="mb-1 inline-flex items-center gap-2 rounded-full border border-violet-400/30 bg-violet-500/20 px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-violet-200">
          <span>{catMeta.icon}</span>
          <span>{stage ? `Этап ${stage.id}: ${stage.title}` : catMeta.title}</span>
        </div>

        {/* Big Mascot celebration pop-in from 3rd photo */}
        <MascotPop
          visible={true}
          mode="victory"
          message={
            stars >= 2
              ? "Феноменально! Раунд твой!"
              : stars === 1
                ? "Хороший заход! Дальше — мощнее!"
                : "Не сдавайся, давай реванш!"
          }
          subMessage={`Верных ответов: ${finishedResult.correctCount} из ${finishedResult.totalQuestions} (${pct}%)`}
        />

        {/* Stars */}
        <div className="mt-1 flex items-center gap-2 text-3xl sm:text-4xl">
          {[1, 2, 3].map((s) => (
            <span
              key={s}
              className={`transition-transform duration-300 ${
                s <= stars
                  ? "scale-110 text-amber-400 drop-shadow-[0_0_12px_rgba(251,191,36,0.7)]"
                  : "text-white/15"
              }`}
            >
              ★
            </span>
          ))}
        </div>

        {/* Reward Cards */}
        <div className="mt-6 grid w-full grid-cols-3 gap-3">
          <div className="rounded-2xl border border-violet-400/25 bg-white/[0.05] p-3.5">
            <div className="text-xs font-bold text-violet-200/75">Опыт</div>
            <div className="font-display mt-1 text-xl font-extrabold text-violet-300">
              +{finishedResult.earnedXp} XP
            </div>
          </div>
          <div className="rounded-2xl border border-amber-400/25 bg-white/[0.05] p-3.5">
            <div className="text-xs font-bold text-amber-200/75">Монеты</div>
            <div className="font-display mt-1 text-xl font-extrabold text-amber-300">
              +{finishedResult.earnedCoins} 🪙
            </div>
          </div>
          <div className="rounded-2xl border border-sky-400/25 bg-white/[0.05] p-3.5">
            <div className="text-xs font-bold text-sky-200/75">Кристаллы</div>
            <div className="font-display mt-1 text-xl font-extrabold text-sky-300">
              +{finishedResult.earnedGems} 💎
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-4 text-xs font-bold text-violet-200/80">
          <span>🔥 Лучшее комбо: ×{Math.max(1, finishedResult.bestComboInRound)}</span>
          <span>🎯 Точность: {pct}%</span>
        </div>

        <div className="mt-7 flex w-full flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={onExit}
            className="flex-1 cursor-pointer rounded-2xl border border-white/15 bg-white/5 px-5 py-3.5 font-display text-sm font-bold text-white transition hover:bg-white/10 active:scale-95"
          >
            На главный экран
          </button>
        </div>
      </div>
    );
  }

  if (!currentQ) return null;

  const progressPct = Math.round(((index + (isAnswered ? 1 : 0)) / questions.length) * 100);
  const timerPct = Math.round((timeLeft / QUESTION_SECONDS) * 100);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 pb-8">
      {/* Top Quiz Show HUD */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-violet-400/20 bg-[#171336]/95 px-4 py-3 shadow-lg">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onExit();
            }}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-white/15 bg-white/5 text-sm font-bold text-violet-100 transition hover:bg-white/15 active:scale-95"
            title="Выйти в меню"
          >
            ←
          </button>
          <div>
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-violet-300">
              <span>{catMeta.icon}</span>
              <span>{stage ? `Этап ${stage.id}: ${stage.title}` : catMeta.title}</span>
            </div>
            <div className="text-xs font-semibold text-violet-200/70">
              Вопрос {index + 1} из {questions.length}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {combo >= 1 && (
            <div className="rounded-full border border-orange-400/40 bg-gradient-to-r from-orange-500/25 to-amber-500/25 px-3 py-1 text-xs font-extrabold text-amber-300">
              🔥 Комбо ×{combo}
            </div>
          )}
          <div className="rounded-full border border-violet-400/30 bg-violet-500/20 px-3 py-1 text-xs font-extrabold text-violet-200">
            +{earnedXp} XP
          </div>
          <div
            className={`min-w-[62px] rounded-full border px-3 py-1 text-center text-xs font-extrabold transition-colors ${
              timeLeft <= 6
                ? "border-rose-400/60 bg-rose-500/25 text-rose-200"
                : "border-sky-400/35 bg-sky-500/15 text-sky-200"
            }`}
          >
            ⏱ {timeLeft}с
          </div>
        </div>

        {/* Question + Timer dual progress bar */}
        <div className="grid w-full grid-cols-2 gap-2 pt-1">
          <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-400 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                timeLeft <= 6 ? "bg-rose-500" : "bg-sky-400"
              }`}
              style={{ width: `${Math.min(100, timerPct)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Main Question Stage Card */}
      <div
        key={currentQ.id}
        className="animate-card-enter relative overflow-hidden rounded-3xl border border-violet-400/25 bg-gradient-to-b from-[#21184a]/95 to-[#151133]/95 p-5 shadow-2xl sm:p-7"
      >
        {/* Question Meta Tags */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="rounded-full border border-violet-400/30 bg-violet-500/20 px-3 py-0.5 text-xs font-extrabold text-violet-200">
              {currentQ.subjectTag}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                currentQ.difficulty === "easy"
                  ? "bg-emerald-500/20 text-emerald-300"
                  : currentQ.difficulty === "medium"
                    ? "bg-amber-500/20 text-amber-300"
                    : "bg-rose-500/20 text-rose-300"
              }`}
            >
              {difficultyLabel} • +{currentQ.xp} XP
            </span>
          </div>

          {shieldActive && (
            <span className="rounded-full border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-0.5 text-xs font-extrabold text-emerald-300">
              🛡️ Щит серии активен
            </span>
          )}
        </div>

        {/* Question Text */}
        <h2 className="font-display mt-4 text-lg font-bold leading-snug text-white sm:text-2xl">
          {currentQ.question}
        </h2>

        {/* Mascot Hint Box (when Hint action clicked) */}
        {showHint && (
          <div className="animate-card-enter mt-4 flex items-center gap-3 rounded-2xl border border-lime-400/35 bg-lime-400/10 px-4 py-3">
            <Image
              src="/mascot.png"
              alt="Подсказка Слаймика"
              width={260}
              height={210}
              className="h-10 w-auto shrink-0"
            />
            <div className="text-xs font-semibold leading-relaxed text-lime-100 sm:text-sm">
              <span className="font-extrabold text-lime-300">Подсказка Слаймика: </span>
              {currentQ.hint}
            </div>
          </div>
        )}

        {/* Answer Options */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {currentQ.options.map((opt, idx) => {
            const isEliminated = eliminatedIndices.includes(idx);
            const isCorrectOpt = idx === currentQ.correctIndex;
            const isChosen = idx === selectedIdx;
            const letter = ["A", "B", "C", "D"][idx];

            let btnStyle =
              "border-white/15 bg-white/[0.04] hover:border-violet-400/60 hover:bg-violet-500/15 text-white";
            if (isEliminated) {
              btnStyle =
                "border-white/5 bg-white/[0.02] text-white/25 opacity-40 cursor-not-allowed";
            } else if (isAnswered) {
              if (isCorrectOpt) {
                btnStyle =
                  "border-emerald-400 bg-emerald-500/25 text-white shadow-[0_0_24px_rgba(16,185,129,0.35)]";
              } else if (isChosen) {
                btnStyle =
                  "border-rose-400 bg-rose-500/25 text-rose-100";
              } else {
                btnStyle =
                  "border-white/10 bg-white/[0.02] text-white/50";
              }
            }

            return (
              <button
                key={idx}
                type="button"
                disabled={isAnswered || isEliminated}
                onClick={() => handleSelectOption(idx)}
                className={`group flex min-h-[62px] cursor-pointer items-center gap-3 rounded-2xl border p-3.5 text-left transition-all duration-150 active:scale-[0.985] ${btnStyle}`}
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold transition-colors ${
                    isAnswered && isCorrectOpt
                      ? "bg-emerald-400 text-slate-950"
                      : isAnswered && isChosen
                        ? "bg-rose-400 text-slate-950"
                        : "bg-white/10 text-violet-200 group-hover:bg-violet-500 group-hover:text-white"
                  }`}
                >
                  {letter}
                </span>
                <span className="text-sm font-bold leading-snug sm:text-base">
                  {opt}
                </span>
              </button>
            );
          })}
        </div>

        {/* Explanation + AI Wrong-Answer Breakdown + Next Button */}
        {isAnswered && (
          <div className="animate-card-enter mt-5 flex flex-col gap-3 rounded-2xl border border-white/15 bg-[#120e29]/90 p-4">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="min-w-0">
                <div
                  className={`text-xs font-extrabold uppercase tracking-wider ${
                    selectedIdx === currentQ.correctIndex
                      ? "text-emerald-400"
                      : "text-rose-400"
                  }`}
                >
                  {timedOut
                    ? "⏰ Время вышло!"
                    : selectedIdx === currentQ.correctIndex
                      ? "✨ Точно в цель!"
                      : "💡 Не совсем так"}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-violet-100/85 sm:text-sm">
                  {currentQ.explanation}
                </p>

                {/* Instant option-specific explanation if AI question generated wrongReasons */}
                {selectedIdx !== null &&
                  selectedIdx !== currentQ.correctIndex &&
                  currentQ.wrongReasons?.[selectedIdx] && (
                    <div className="mt-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-200">
                      <span className="font-extrabold">
                        Почему «{currentQ.options[selectedIdx]}» неверно:{" "}
                      </span>
                      {currentQ.wrongReasons[selectedIdx]}
                    </div>
                  )}
              </div>

              <button
                type="button"
                onClick={handleNext}
                className="shrink-0 cursor-pointer rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-3 font-display text-sm font-bold text-white shadow-lg shadow-violet-600/35 transition hover:scale-[1.03] hover:brightness-110 active:scale-95"
              >
                {index + 1 >= questions.length ? "Итоги шоу →" : "Дальше →"}
              </button>
            </div>

            {/* AI Deep Solution & Talking Slime Block (Segment 2: 2.35s - 4.9s) */}
            <div className="border-t border-white/10 pt-3">
              {!aiExplanation && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={aiLoading}
                      onClick={() => handleAskAiExplain()}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3.5 py-2 text-xs font-extrabold text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-50"
                    >
                      <span>🤖</span>
                      <span>
                        {aiLoading
                          ? "AI готовит разбор..."
                          : selectedIdx !== currentQ.correctIndex
                            ? "Разобрать ошибку с AI: почему ответ неверный?"
                            : "Подробнее от AI: почему этот ответ верный?"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const wrongNote =
                          selectedIdx !== null &&
                          selectedIdx !== currentQ.correctIndex &&
                          currentQ.wrongReasons?.[selectedIdx]
                            ? ` Почему вариант ${currentQ.options[selectedIdx]} неверный: ${currentQ.wrongReasons[selectedIdx]}`
                            : "";
                        speakTextWithSlime(`${currentQ.explanation}${wrongNote}`);
                      }}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-lime-400/35 bg-lime-400/15 px-3 py-2 text-xs font-extrabold text-lime-200 transition hover:bg-lime-400/25"
                    >
                      <span>{slimeSpeaking ? "⏹ Стоп" : "🔊 Озвучить Слизнем"}</span>
                    </button>
                  </div>

                  {!hasConfiguredAiKey() && (
                    <span className="text-[11px] font-semibold text-violet-300/70">
                      Нужен ключ Gemini/OpenAI в «AI-Режиме»
                    </span>
                  )}
                </div>
              )}

              {slimeSpeaking && !aiExplanation && (
                <div className="animate-card-enter mt-3 flex items-center gap-3 rounded-2xl border border-lime-400/35 bg-lime-400/10 p-3">
                  <SlimeVideo
                    mode="talk"
                    isSpeaking={true}
                    className="h-24 w-28 shrink-0"
                  />
                  <div className="text-xs font-bold text-lime-200">
                    Слизень озвучивает объяснение ответа...
                  </div>
                </div>
              )}

              {aiError && (
                <div className="mt-2 rounded-xl border border-rose-400/35 bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-200">
                  {aiError}
                </div>
              )}

              {aiExplanation && (
                <div className="animate-card-enter rounded-2xl border border-cyan-400/35 bg-cyan-500/10 p-3.5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                    <button
                      type="button"
                      onClick={() => speakTextWithSlime(aiExplanation)}
                      className="shrink-0 cursor-pointer self-start focus:outline-none"
                      title="Нажмите, чтобы озвучить или остановить"
                    >
                      <SlimeVideo
                        mode="talk"
                        isSpeaking={slimeSpeaking}
                        className="h-28 w-32 sm:h-32 sm:w-36"
                      />
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-cyan-300">
                          🤖 Разбор от AI-Слизня
                        </span>
                        <button
                          type="button"
                          onClick={() => speakTextWithSlime(aiExplanation)}
                          className="cursor-pointer rounded-full border border-lime-400/40 bg-lime-400/15 px-2.5 py-0.5 text-[11px] font-extrabold text-lime-200 transition hover:bg-lime-400/25"
                        >
                          {slimeSpeaking ? "⏹ Остановить голос" : "🔊 Озвучить"}
                        </button>
                      </div>
                      <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-cyan-50/90 sm:text-sm">
                        {aiExplanation}
                      </p>
                    </div>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (followUpText.trim()) {
                        handleAskAiExplain(followUpText.trim());
                      }
                    }}
                    className="mt-3 flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={followUpText}
                      onChange={(e) => setFollowUpText(e.target.value)}
                      placeholder="Спросить AI: например, «почему не вариант B?»"
                      className="flex-1 rounded-xl border border-white/15 bg-[#0c0920] px-3 py-2 text-xs font-semibold text-white placeholder:text-violet-300/45 focus:border-cyan-400 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={aiLoading || !followUpText.trim()}
                      className="cursor-pointer rounded-xl bg-cyan-500 px-3.5 py-2 text-xs font-extrabold text-slate-950 transition hover:brightness-110 disabled:opacity-45"
                    >
                      {aiLoading ? "..." : "Спросить"}
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Game Show Actions / Lifelines Bar */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <button
          type="button"
          disabled={isAnswered || eliminatedIndices.length > 0 || (usedFifty && playerCoins < 30)}
          onClick={triggerFifty}
          className="flex cursor-pointer items-center justify-between rounded-2xl border border-violet-400/25 bg-[#1a143c]/95 px-3.5 py-2.5 text-left transition hover:border-violet-300/50 hover:bg-[#231b4f] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <div>
            <div className="text-xs font-extrabold text-white">⚡ 50 / 50</div>
            <div className="text-[11px] font-semibold text-violet-300">
              {usedFifty ? "30 🪙" : "Бесплатно"}
            </div>
          </div>
          <span className="text-base">✂️</span>
        </button>

        <button
          type="button"
          disabled={isAnswered || showHint || (usedHintFree && playerCoins < 25)}
          onClick={triggerHint}
          className="flex cursor-pointer items-center justify-between rounded-2xl border border-lime-400/25 bg-[#1a143c]/95 px-3.5 py-2.5 text-left transition hover:border-lime-300/50 hover:bg-[#231b4f] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <div>
            <div className="text-xs font-extrabold text-lime-300">Подсказка</div>
            <div className="text-[11px] font-semibold text-violet-300">
              {usedHintFree ? "25 🪙" : "Бесплатно"}
            </div>
          </div>
          <Image src="/mascot.png" alt="" width={260} height={210} className="h-6 w-auto" />
        </button>

        <button
          type="button"
          disabled={isAnswered || (usedTimeFree && playerCoins < 20)}
          onClick={triggerExtraTime}
          className="flex cursor-pointer items-center justify-between rounded-2xl border border-sky-400/25 bg-[#1a143c]/95 px-3.5 py-2.5 text-left transition hover:border-sky-300/50 hover:bg-[#231b4f] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <div>
            <div className="text-xs font-extrabold text-sky-300">+15 секунд</div>
            <div className="text-[11px] font-semibold text-violet-300">
              {usedTimeFree ? "20 🪙" : "Бесплатно"}
            </div>
          </div>
          <span className="text-base">⏳</span>
        </button>

        <button
          type="button"
          disabled={isAnswered || shieldActive || (usedShieldFree && playerCoins < 35)}
          onClick={triggerShield}
          className="flex cursor-pointer items-center justify-between rounded-2xl border border-emerald-400/25 bg-[#1a143c]/95 px-3.5 py-2.5 text-left transition hover:border-emerald-300/50 hover:bg-[#231b4f] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <div>
            <div className="text-xs font-extrabold text-emerald-300">Щит комбо</div>
            <div className="text-[11px] font-semibold text-violet-300">
              {shieldActive ? "Активен" : usedShieldFree ? "35 🪙" : "Бесплатно"}
            </div>
          </div>
          <span className="text-base">🛡️</span>
        </button>
      </div>

      {/* Mascot Toast Fly-In after every successful answer */}
      <MascotPop
        key={mascotKey}
        visible={mascotVisible}
        mode="toast"
        message={mascotMsg}
        subMessage={mascotSub}
        combo={combo}
        onDismiss={() => setMascotVisible(false)}
      />
    </div>
  );
}
