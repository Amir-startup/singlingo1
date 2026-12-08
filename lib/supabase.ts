import { createClient, SupabaseClient } from "@supabase/supabase-js";
import {
  CategoryId,
  LeaderboardEntry,
  QUESTIONS,
  QuizQuestion,
} from "./quiz-data";
import { getLevelFromXp, PlayerState } from "./storage";

let supabaseInstance: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY;
  return Boolean(url && key);
}

export function getSupabaseClient(): SupabaseClient | null {
  if (typeof window === "undefined") return null;
  if (supabaseInstance) return supabaseInstance;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY;

  if (!url || !key) return null;

  supabaseInstance = createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  });
  return supabaseInstance;
}

export async function setSupabaseAuthSession(tokens: {
  access_token: string;
  refresh_token: string;
}): Promise<string | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  try {
    const { data, error } = await client.auth.setSession({
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
    });
    if (error) return null;
    return data.user?.id ?? null;
  } catch {
    return null;
  }
}

export async function signOutSupabase(): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  try {
    await client.auth.signOut();
  } catch {
    // ignore
  }
}

export async function ensureAnonymousSession(): Promise<string | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  try {
    const { data: sessionData } = await client.auth.getSession();
    if (sessionData.session?.user?.id) {
      return sessionData.session.user.id;
    }

    const { data, error } = await client.auth.signInAnonymously();
    if (error || !data.user?.id) return null;
    return data.user.id;
  } catch {
    return null;
  }
}

interface QuestionRow {
  id: number;
  category: string;
  subject_tag: string | null;
  question: string;
  option_1: string;
  option_2: string;
  option_3: string;
  option_4: string;
  correct_option: number;
  hint: string | null;
  explanation: string | null;
  difficulty: string | null;
  xp: number | null;
}

const VALID_CATEGORIES = new Set<Exclude<CategoryId, "blitz">>([
  "school",
  "space",
  "philosophy",
  "psychology",
  "world",
]);

export async function fetchQuestionsFromSupabase(): Promise<{
  questions: QuizQuestion[];
  fromDatabase: boolean;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return { questions: QUESTIONS, fromDatabase: false };
  }

  try {
    const { data, error } = await client
      .from("questions")
      .select(
        "id, category, subject_tag, question, option_1, option_2, option_3, option_4, correct_option, hint, explanation, difficulty, xp"
      )
      .order("id", { ascending: true });

    if (error || !data || data.length === 0) {
      return { questions: QUESTIONS, fromDatabase: false };
    }

    const mapped: QuizQuestion[] = (data as QuestionRow[])
      .filter(
        (r) =>
          VALID_CATEGORIES.has(r.category as Exclude<CategoryId, "blitz">) &&
          r.correct_option >= 1 &&
          r.correct_option <= 4
      )
      .map((r) => ({
        id: `sb-${r.id}`,
        dbId: r.id,
        category: r.category as Exclude<CategoryId, "blitz">,
        subjectTag: r.subject_tag || "Общее",
        question: r.question,
        options: [r.option_1, r.option_2, r.option_3, r.option_4],
        correctIndex: (r.correct_option - 1) as 0 | 1 | 2 | 3,
        hint: r.hint || "Подумай логически и исключи лишние варианты.",
        explanation: r.explanation || "Верный ответ зафиксирован в базе шоу.",
        difficulty:
          r.difficulty === "medium" || r.difficulty === "hard"
            ? r.difficulty
            : "easy",
        xp: typeof r.xp === "number" && r.xp > 0 ? r.xp : 85,
      }));

    if (mapped.length === 0) {
      return { questions: QUESTIONS, fromDatabase: false };
    }

    return { questions: mapped, fromDatabase: true };
  } catch {
    return { questions: QUESTIONS, fromDatabase: false };
  }
}

interface PlayerRow {
  id: string;
  player_name: string;
  player_email?: string | null;
  avatar: string;
  xp: number;
  coins: number;
  gems: number;
  streak_days: number;
  streak_shields: number;
  last_check_in_date: string | null;
  last_wheel_spin_date: string | null;
  week_days_claimed: number[] | null;
  completed_stages: Record<number, number> | null;
  current_stage_id: number;
  total_correct: number;
  total_answered: number;
  best_combo: number;
  rounds_completed: number;
  category_stats: PlayerState["categoryStats"] | null;
}

export async function fetchPlayerFromSupabase(
  userId: string
): Promise<Partial<PlayerState> | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  try {
    const { data, error } = await client
      .from("players")
      .select("*")
      .eq("id", userId)
      .maybeSingle();

    if (error || !data) return null;
    const row = data as PlayerRow;
    return {
      playerName: row.player_name,
      ...(row.player_email ? { verifiedEmail: row.player_email } : {}),
      avatar: row.avatar,
      xp: row.xp,
      coins: row.coins,
      gems: row.gems,
      streakDays: row.streak_days,
      streakShields: row.streak_shields,
      lastCheckInDate: row.last_check_in_date,
      lastWheelSpinDate: row.last_wheel_spin_date,
      weekDaysClaimed: Array.isArray(row.week_days_claimed)
        ? row.week_days_claimed
        : [],
      completedStages: row.completed_stages ?? {},
      currentStageId: row.current_stage_id,
      totalCorrect: row.total_correct,
      totalAnswered: row.total_answered,
      bestCombo: row.best_combo,
      roundsCompleted: row.rounds_completed,
      ...(row.category_stats ? { categoryStats: row.category_stats } : {}),
    };
  } catch {
    return null;
  }
}

export async function upsertPlayerToSupabase(
  userId: string,
  state: PlayerState
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;

  try {
    await client.from("players").upsert(
      {
        id: userId,
        player_name: state.playerName,
        player_email: state.verifiedEmail ?? null,
        avatar: state.avatar,
        xp: state.xp,
        coins: state.coins,
        gems: state.gems,
        streak_days: state.streakDays,
        streak_shields: state.streakShields,
        last_check_in_date: state.lastCheckInDate,
        last_wheel_spin_date: state.lastWheelSpinDate,
        week_days_claimed: state.weekDaysClaimed,
        completed_stages: state.completedStages,
        current_stage_id: state.currentStageId,
        total_correct: state.totalCorrect,
        total_answered: state.totalAnswered,
        best_combo: state.bestCombo,
        rounds_completed: state.roundsCompleted,
        category_stats: state.categoryStats,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );
  } catch {
    // Non-blocking cloud sync
  }
}

export async function recordAnswerToSupabase(params: {
  userId: string;
  question: QuizQuestion;
  selectedOptionIndex: number | null;
  isCorrect: boolean;
  timeLeftSec: number;
  xpEarned: number;
}): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;

  try {
    await client.from("question_answers").insert({
      player_id: params.userId,
      question_id: params.question.dbId ?? null,
      category: params.question.category,
      subject_tag: params.question.subjectTag,
      selected_option:
        params.selectedOptionIndex !== null
          ? params.selectedOptionIndex + 1
          : null,
      is_correct: params.isCorrect,
      time_left_sec: params.timeLeftSec,
      xp_earned: params.xpEarned,
    });
  } catch {
    // Non-blocking answer logging
  }
}

export async function fetchLeaderboardFromSupabase(
  currentUserId: string | null
): Promise<LeaderboardEntry[]> {
  const client = getSupabaseClient();
  if (!client) return [];

  try {
    const { data, error } = await client
      .from("players")
      .select("id, player_name, avatar, xp, coins, streak_days")
      .order("xp", { ascending: false })
      .limit(20);

    if (error || !data) return [];

    return (
      data as Array<{
        id: string;
        player_name: string;
        avatar: string;
        xp: number;
        coins: number;
        streak_days: number;
      }>
    ).map((row) => {
      const { level } = getLevelFromXp(row.xp);
      return {
        id: row.id,
        name: row.player_name,
        avatar: row.avatar,
        score: row.xp + row.coins * 2,
        streak: row.streak_days,
        level,
        badge: level >= 4 ? "Эрудит" : "Участник",
        isUser: currentUserId ? row.id === currentUserId : false,
      };
    });
  } catch {
    return [];
  }
}
