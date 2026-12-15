"use client";

import React, { useState } from "react";
import Image from "next/image";
import {
  AiConfig,
  AiProvider,
  generateAiQuizQuestions,
  loadAiConfig,
  saveAiConfig,
} from "@/lib/ai";
import { QuizQuestion } from "@/lib/quiz-data";
import { sound } from "@/lib/sound";

interface AiModeModalProps {
  open: boolean;
  onClose: () => void;
  onStartAiRound: (topic: string, questions: QuizQuestion[]) => void;
}

const TOPIC_PRESETS = [
  "⚛️ Квантовая физика",
  "🏛️ Древний Рим",
  "🧠 Когнитивные искажения",
  "🚀 Экзопланеты и космос",
  "💻 Искусственный интеллект",
  "🧬 Генетика и мозг",
];

export function AiModeModal({
  open,
  onClose,
  onStartAiRound,
}: AiModeModalProps) {
  const [topic, setTopic] = useState("");
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [count, setCount] = useState<5 | 7 | 10>(5);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [config, setConfig] = useState<AiConfig>(() => loadAiConfig());
  const [showSettings, setShowSettings] = useState(() => !loadAiConfig().apiKey);

  if (!open) return null;

  const handleSaveConfig = (next: AiConfig) => {
    setConfig(next);
    saveAiConfig(next);
  };

  const handleProviderChange = (provider: AiProvider) => {
    const next: AiConfig = {
      ...config,
      provider,
      model: provider === "gemini" ? "gemini-2.5-flash" : "gpt-4o-mini",
      baseUrl:
        provider === "gemini"
          ? "https://generativelanguage.googleapis.com/v1beta"
          : "https://api.openai.com/v1",
    };
    handleSaveConfig(next);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTopic = topic.trim() || "Наука, космос и удивительные факты";
    setErrorMsg(null);

    if (!config.apiKey.trim()) {
      setShowSettings(true);
      setErrorMsg(
        "Вставьте API-ключ Gemini или OpenAI ниже, чтобы генерировать вопросы на ходу."
      );
      return;
    }

    setLoading(true);
    sound.playClick();

    try {
      const questions = await generateAiQuizQuestions({
        topic: cleanTopic,
        difficulty,
        count,
        config,
      });

      if (questions.length === 0) {
        throw new Error("AI не вернул подходящих вопросов. Попробуйте другую тему.");
      }

      sound.playVictory();
      onStartAiRound(cleanTopic, questions);
    } catch (err) {
      sound.playWrong();
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Не удалось сгенерировать вопросы. Проверьте ключ и интернет."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="AI-режим генерации квиза"
    >
      <div className="animate-card-enter relative max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-3xl border border-cyan-400/35 bg-gradient-to-b from-[#1a1847] via-[#13102d] to-[#0c0a1d] p-5 shadow-2xl sm:p-7">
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

        {/* Header */}
        <div className="flex items-center gap-3.5">
          <Image
            src="/mascot.png"
            alt="AI Слаймик"
            width={260}
            height={210}
            className="animate-mascot-idle h-16 w-auto shrink-0 drop-shadow-[0_8px_18px_rgba(34,211,238,0.45)]"
          />
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-cyan-300">
              🤖 AI-Студия • Генерация на ходу
            </span>
            <h2 className="font-display mt-1 text-xl font-extrabold text-white sm:text-2xl">
              Создать AI-Квиз на любую тему
            </h2>
          </div>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-violet-200/80 sm:text-sm">
          Нейросеть придумает свежие вопросы, подсказки и подробный разбор — почему правильный ответ верный, а остальные варианты ошибочны.
        </p>

        {errorMsg && (
          <div className="mt-4 rounded-2xl border border-rose-400/45 bg-rose-500/15 px-4 py-3 text-xs font-bold text-rose-200">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleGenerate} className="mt-5 flex flex-col gap-4">
          {/* Topic Input */}
          <div>
            <label
              htmlFor="ai-topic-input"
              className="mb-1.5 block text-xs font-extrabold text-violet-200"
            >
              Тема квиза
            </label>
            <input
              id="ai-topic-input"
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Например: Чёрные дыры, Философия стоиков, Биология..."
              className="w-full rounded-2xl border border-violet-400/35 bg-[#0c0920] px-4 py-3 text-sm font-bold text-white placeholder:text-violet-300/40 focus:border-cyan-400 focus:outline-none"
            />
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {TOPIC_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    sound.playClick();
                    setTopic(preset.replace(/^[^\s]+\s/, ""));
                  }}
                  className="cursor-pointer rounded-full border border-white/15 bg-white/[0.05] px-3 py-1 text-[11px] font-bold text-violet-100 transition hover:border-cyan-400/50 hover:bg-cyan-500/15"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {/* Difficulty & Count */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 text-xs font-extrabold text-violet-200">
                Сложность
              </div>
              <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-white/10 bg-[#0c0920] p-1">
                {(
                  [
                    { id: "easy", label: "Базовый" },
                    { id: "medium", label: "Средний" },
                    { id: "hard", label: "Сложный" },
                  ] as const
                ).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      sound.playClick();
                      setDifficulty(d.id);
                    }}
                    className={`cursor-pointer rounded-xl py-2 text-xs font-extrabold transition ${
                      difficulty === d.id
                        ? "bg-gradient-to-r from-cyan-500 to-indigo-600 text-white"
                        : "text-violet-200/70 hover:text-white"
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-xs font-extrabold text-violet-200">
                Вопросов в раунде
              </div>
              <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-white/10 bg-[#0c0920] p-1">
                {([5, 7, 10] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => {
                      sound.playClick();
                      setCount(n);
                    }}
                    className={`cursor-pointer rounded-xl py-2 text-xs font-extrabold transition ${
                      count === n
                        ? "bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white"
                        : "text-violet-200/70 hover:text-white"
                    }`}
                  >
                    {n} вопр.
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Collapsible AI Key Settings */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
            <button
              type="button"
              onClick={() => setShowSettings((s) => !s)}
              className="flex w-full cursor-pointer items-center justify-between text-xs font-extrabold text-violet-200"
            >
              <span className="flex items-center gap-2">
                <span>⚙️ Настройки AI-ключа</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] ${
                    config.apiKey
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "bg-amber-500/20 text-amber-300"
                  }`}
                >
                  {config.apiKey ? "Подключён ✓" : "Нужен ключ"}
                </span>
              </span>
              <span>{showSettings ? "▲" : "▼"}</span>
            </button>

            {showSettings && (
              <div className="mt-3 flex flex-col gap-2.5 border-t border-white/10 pt-3">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleProviderChange("gemini")}
                    className={`cursor-pointer rounded-xl border py-2 text-xs font-extrabold transition ${
                      config.provider === "gemini"
                        ? "border-cyan-400/60 bg-cyan-500/20 text-cyan-200"
                        : "border-white/10 bg-white/5 text-violet-200/75"
                    }`}
                  >
                    Google Gemini
                  </button>
                  <button
                    type="button"
                    onClick={() => handleProviderChange("openai")}
                    className={`cursor-pointer rounded-xl border py-2 text-xs font-extrabold transition ${
                      config.provider === "openai"
                        ? "border-lime-400/60 bg-lime-500/20 text-lime-200"
                        : "border-white/10 bg-white/5 text-violet-200/75"
                    }`}
                  >
                    OpenAI / Groq / OpenRouter
                  </button>
                </div>

                <input
                  type="password"
                  value={config.apiKey}
                  onChange={(e) =>
                    handleSaveConfig({ ...config, apiKey: e.target.value.trim() })
                  }
                  placeholder={
                    config.provider === "gemini"
                      ? "Вставьте Gemini API Key (AIza...)"
                      : "Вставьте API Key (sk-...)"
                  }
                  className="w-full rounded-xl border border-white/15 bg-[#0c0920] px-3 py-2 text-xs font-bold text-white placeholder:text-violet-300/40 focus:border-cyan-400 focus:outline-none"
                />

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={config.model}
                    onChange={(e) =>
                      handleSaveConfig({ ...config, model: e.target.value })
                    }
                    placeholder="Модель (gemini-2.5-flash)"
                    className="w-full rounded-xl border border-white/15 bg-[#0c0920] px-3 py-2 text-xs font-semibold text-violet-100 focus:border-cyan-400 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={config.baseUrl}
                    onChange={(e) =>
                      handleSaveConfig({ ...config, baseUrl: e.target.value })
                    }
                    placeholder="Base URL"
                    className="w-full rounded-xl border border-white/15 bg-[#0c0920] px-3 py-2 text-xs font-semibold text-violet-100 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 via-indigo-600 to-violet-600 py-3.5 font-display text-sm font-bold text-white shadow-lg shadow-cyan-600/30 transition hover:scale-[1.02] hover:brightness-110 active:scale-95 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "🤖 AI генерирует вопросы..." : "Сгенерировать и начать шоу ✨"}
          </button>
        </form>
      </div>
    </div>
  );
}
