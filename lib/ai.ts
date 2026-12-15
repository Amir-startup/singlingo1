import { QuizQuestion } from "./quiz-data";

export type AiProvider = "gemini" | "openai";

export interface AiConfig {
  provider: AiProvider;
  apiKey: string;
  model: string;
  baseUrl: string;
}

const AI_CONFIG_KEY = "lumina_ai_config_v1";

export function getDefaultAiConfig(): AiConfig {
  const envGemini = process.env.NEXT_PUBLIC_GEMINI_API_KEY?.trim() || "";
  const envOpenAi = process.env.NEXT_PUBLIC_OPENAI_API_KEY?.trim() || "";

  if (envGemini) {
    return {
      provider: "gemini",
      apiKey: envGemini,
      model: "gemini-2.5-flash",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    };
  }

  if (envOpenAi) {
    return {
      provider: "openai",
      apiKey: envOpenAi,
      model: "gpt-4o-mini",
      baseUrl: "https://api.openai.com/v1",
    };
  }

  return {
    provider: "gemini",
    apiKey: "",
    model: "gemini-2.5-flash",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
  };
}

export function loadAiConfig(): AiConfig {
  const def = getDefaultAiConfig();
  if (typeof window === "undefined") return def;
  try {
    const raw = window.localStorage.getItem(AI_CONFIG_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<AiConfig>;
    return {
      provider: parsed.provider === "openai" ? "openai" : "gemini",
      apiKey: parsed.apiKey?.trim() || def.apiKey,
      model:
        parsed.model?.trim() ||
        (parsed.provider === "openai" ? "gpt-4o-mini" : "gemini-2.5-flash"),
      baseUrl:
        parsed.baseUrl?.trim() ||
        (parsed.provider === "openai"
          ? "https://api.openai.com/v1"
          : "https://generativelanguage.googleapis.com/v1beta"),
    };
  } catch {
    return def;
  }
}

export function saveAiConfig(config: AiConfig): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // ignore storage errors
  }
}

export function hasConfiguredAiKey(): boolean {
  return Boolean(loadAiConfig().apiKey);
}

async function callAiText(params: {
  prompt: string;
  jsonMode?: boolean;
  config?: AiConfig;
}): Promise<string> {
  const cfg = params.config ?? loadAiConfig();
  if (!cfg.apiKey) {
    throw new Error(
      "Не задан API-ключ AI. Нажмите «Настройки AI» и вставьте ключ Gemini или OpenAI."
    );
  }

  if (cfg.provider === "gemini") {
    const base = cfg.baseUrl.replace(/\/$/, "");
    const model = cfg.model || "gemini-2.5-flash";
    const url = `${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: params.prompt }] }],
        generationConfig: {
          temperature: 0.7,
          ...(params.jsonMode ? { responseMimeType: "application/json" } : {}),
        },
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      throw new Error(
        `Ошибка Gemini API (${res.status}): ${errBody.slice(0, 180) || "проверьте ключ и модель"}`
      );
    }

    const data = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error("AI вернул пустой ответ.");
    return text;
  }

  // OpenAI / OpenRouter / Groq compatible endpoint
  const base = (cfg.baseUrl || "https://api.openai.com/v1").replace(/\/$/, "");
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify({
      model: cfg.model || "gpt-4o-mini",
      temperature: 0.7,
      ...(params.jsonMode ? { response_format: { type: "json_object" } } : {}),
      messages: [
        {
          role: "system",
          content:
            "Ты ведущий интеллектуального квиз-шоу на русском языке. Отвечай чётко, фактологически точно и увлекательно.",
        },
        { role: "user", content: params.prompt },
      ],
    }),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    throw new Error(
      `Ошибка AI API (${res.status}): ${errBody.slice(0, 180) || "проверьте API-ключ и URL"}`
    );
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error("AI вернул пустой ответ.");
  return text;
}

interface RawAiQuestion {
  subjectTag?: string;
  question?: string;
  options?: string[];
  correctIndex?: number;
  hint?: string;
  explanation?: string;
  wrongReasons?: string[];
}

export async function generateAiQuizQuestions(params: {
  topic: string;
  difficulty: "easy" | "medium" | "hard";
  count: number;
  config?: AiConfig;
}): Promise<QuizQuestion[]> {
  const diffLabel =
    params.difficulty === "easy"
      ? "базовый (интересные факты)"
      : params.difficulty === "medium"
        ? "средний (эрудиция и логика)"
        : "сложный (для знатоков)";

  const prompt = `Сгенерируй ровно ${params.count} увлекательных НЕ-риторических вопросов для квиз-шоу на тему: "${params.topic}".
Уровень сложности: ${diffLabel}.
Требования:
1. Каждый вопрос должен иметь ровно 1 объективно правильный ответ и 3 правдоподобных неверных варианта.
2. Запрещены вопросы мнений или риторические вопросы.
3. Для каждого вопроса обязательно напиши:
   - "subjectTag": короткий тег подтемы (1-2 слова)
   - "question": текст вопроса на русском
   - "options": массив ровно из 4 строк
   - "correctIndex": число от 0 до 3 (индекс правильного варианта)
   - "hint": подсказка без прямого спойлера
   - "explanation": почему правильный ответ верный (1-2 предложения)
   - "wrongReasons": массив ровно из 4 коротких объяснений (по одному на каждый вариант options[0..3]: почему этот вариант верный или почему он ошибочный).

Верни строго JSON объект вида:
{
  "questions": [ ... ]
}`;

  const raw = await callAiText({
    prompt,
    jsonMode: true,
    config: params.config,
  });

  const cleaned = raw
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  const parsed = JSON.parse(cleaned) as { questions?: RawAiQuestion[] } | RawAiQuestion[];
  const list = Array.isArray(parsed) ? parsed : parsed.questions;

  if (!Array.isArray(list) || list.length === 0) {
    throw new Error("Не удалось распознать список вопросов от AI.");
  }

  const xpByDiff =
    params.difficulty === "easy" ? 90 : params.difficulty === "medium" ? 115 : 140;

  return list
    .filter(
      (q) =>
        typeof q.question === "string" &&
        Array.isArray(q.options) &&
        q.options.length === 4 &&
        typeof q.correctIndex === "number" &&
        q.correctIndex >= 0 &&
        q.correctIndex <= 3
    )
    .slice(0, params.count)
    .map((q, idx) => {
      const reasons =
        Array.isArray(q.wrongReasons) && q.wrongReasons.length === 4
          ? ([
              String(q.wrongReasons[0] ?? ""),
              String(q.wrongReasons[1] ?? ""),
              String(q.wrongReasons[2] ?? ""),
              String(q.wrongReasons[3] ?? ""),
            ] as [string, string, string, string])
          : undefined;

      return {
        id: `ai-${Date.now()}-${idx}`,
        category: "ai" as const,
        subjectTag: q.subjectTag?.trim() || params.topic.slice(0, 20),
        question: q.question!.trim(),
        options: [
          String(q.options![0]),
          String(q.options![1]),
          String(q.options![2]),
          String(q.options![3]),
        ],
        correctIndex: q.correctIndex as 0 | 1 | 2 | 3,
        hint: q.hint?.trim() || "Подумай, какие варианты точно можно исключить.",
        explanation:
          q.explanation?.trim() ||
          `Правильный ответ: ${q.options![q.correctIndex!]}.`,
        wrongReasons: reasons,
        difficulty: params.difficulty,
        xp: xpByDiff,
      };
    });
}

export async function explainAnswerWithAi(params: {
  question: QuizQuestion;
  selectedOptionIndex: number | null;
  followUpQuestion?: string;
  config?: AiConfig;
}): Promise<string> {
  const chosenText =
    params.selectedOptionIndex !== null
      ? params.question.options[params.selectedOptionIndex]
      : "Время вышло (ответ не выбран)";
  const correctText = params.question.options[params.question.correctIndex];
  const isCorrect = params.selectedOptionIndex === params.question.correctIndex;

  const prompt = params.followUpQuestion
    ? `Вопрос квиза: "${params.question.question}"
Варианты: ${params.question.options.map((o, i) => `${i + 1}) ${o}`).join("; ")}
Правильный ответ: "${correctText}".
Игрок выбрал: "${chosenText}".
Уточняющий вопрос игрока: "${params.followUpQuestion}"
Ответь коротко, понятно и дружелюбно на русском (3-5 предложений).`
    : `Вопрос квиза: "${params.question.question}"
Варианты: ${params.question.options.map((o, i) => `${i + 1}) ${o}`).join("; ")}
Правильный ответ: "${correctText}".
Игрок выбрал: "${chosenText}" (${isCorrect ? "верно" : "неверно"}).

Объясни на русском языке (3-5 предложений, без воды):
1. ${isCorrect ? "Почему выбранный ответ действительно верный и чем он интересен." : `Почему выбранный вариант "${chosenText}" НЕПРАВИЛЬНЫЙ (в чём конкретная ошибка/путаница).`}
2. Почему верным является именно "${correctText}".
3. Короткий приём, как это легко запомнить.`;

  return callAiText({
    prompt,
    jsonMode: false,
    config: params.config,
  });
}
