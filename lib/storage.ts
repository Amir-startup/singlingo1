import { CategoryId } from "./quiz-data";

export interface CategoryStats {
  correct: number;
  answered: number;
}

export interface PlayerState {
  playerName: string;
  verifiedEmail?: string | null;
  avatar: string;
  xp: number;
  coins: number;
  gems: number;
  streakDays: number;
  streakShields: number;
  lastCheckInDate: string | null; // YYYY-MM-DD
  weekDaysClaimed: number[]; // 0..6 (Пн..Вс)
  completedStages: Record<number, number>; // stageId -> stars (1..3)
  currentStageId: number;
  totalCorrect: number;
  totalAnswered: number;
  bestCombo: number;
  roundsCompleted: number;
  soundEnabled: boolean;
  lastWheelSpinDate: string | null;
  categoryStats: Record<Exclude<CategoryId, "blitz" | "ai">, CategoryStats>;
}

const STORAGE_KEY = "lumina_quiz_state_v1";

export function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

let cachedTodayKey: string | null = null;
const todayListeners = new Set<() => void>();

export function subscribeTodayKey(listener: () => void): () => void {
  todayListeners.add(listener);
  return () => {
    todayListeners.delete(listener);
  };
}

export function getClientTodayKey(): string {
  if (typeof window === "undefined") return "";
  if (!cachedTodayKey) {
    cachedTodayKey = getTodayKey();
  }
  return cachedTodayKey;
}

export function getServerTodayKey(): string {
  return "";
}

export const DEFAULT_PLAYER_STATE: PlayerState = {
  playerName: "Игрок Шоу",
  verifiedEmail: null,
  avatar: "🌟",
  xp: 520,
  coins: 240,
  gems: 3,
  streakDays: 4,
  streakShields: 2,
  lastCheckInDate: null,
  weekDaysClaimed: [0, 1, 2, 3],
  completedStages: {
    1: 3,
    2: 2,
    3: 3,
  },
  currentStageId: 4,
  totalCorrect: 14,
  totalAnswered: 17,
  bestCombo: 4,
  roundsCompleted: 3,
  soundEnabled: true,
  lastWheelSpinDate: null,
  categoryStats: {
    school: { correct: 4, answered: 5 },
    space: { correct: 3, answered: 4 },
    philosophy: { correct: 3, answered: 4 },
    psychology: { correct: 2, answered: 2 },
    world: { correct: 2, answered: 2 },
  },
};

export function loadPlayerState(): PlayerState {
  if (typeof window === "undefined") return DEFAULT_PLAYER_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PLAYER_STATE;
    const parsed = JSON.parse(raw) as Partial<PlayerState>;
    return {
      ...DEFAULT_PLAYER_STATE,
      ...parsed,
      categoryStats: {
        ...DEFAULT_PLAYER_STATE.categoryStats,
        ...(parsed.categoryStats ?? {}),
      },
      completedStages: {
        ...DEFAULT_PLAYER_STATE.completedStages,
        ...(parsed.completedStages ?? {}),
      },
    };
  } catch {
    return DEFAULT_PLAYER_STATE;
  }
}

export function savePlayerState(state: PlayerState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

let cachedClientState: PlayerState | null = null;
const listeners = new Set<() => void>();

export function subscribePlayerState(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getClientPlayerSnapshot(): PlayerState {
  if (typeof window === "undefined") return DEFAULT_PLAYER_STATE;
  if (!cachedClientState) {
    cachedClientState = loadPlayerState();
  }
  return cachedClientState;
}

export function getServerPlayerSnapshot(): PlayerState {
  return DEFAULT_PLAYER_STATE;
}

export function updatePlayerState(updater: (prev: PlayerState) => PlayerState): void {
  const current = getClientPlayerSnapshot();
  const next = updater(current);
  cachedClientState = next;
  savePlayerState(next);
  listeners.forEach((fn) => fn());
}

export function getLevelFromXp(xp: number): {
  level: number;
  currentXp: number;
  nextLevelXp: number;
  percent: number;
} {
  const perLevel = 450;
  const level = Math.floor(xp / perLevel) + 1;
  const currentXp = xp % perLevel;
  const percent = Math.round((currentXp / perLevel) * 100);
  return { level, currentXp, nextLevelXp: perLevel, percent };
}
