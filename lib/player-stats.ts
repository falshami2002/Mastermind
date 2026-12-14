/**
 * Local profile / form stats until match results are persisted in Postgres.
 * Safe to call from the browser only.
 */

export type MatchResultLetter = "W" | "D" | "L";

export type ModeRecord = {
  played: number;
  wins: number;
  losses: number;
};

export type PlayerStats = {
  displayName: string;
  level: number;
  xp: number;
  played: number;
  wins: number;
  losses: number;
  draws: number;
  form: MatchResultLetter[];
  byMode: Record<string, ModeRecord>;
  updatedAt: string;
};

const STORAGE_KEY = "mastermind.playerStats.v1";
const MAX_FORM = 8;

function emptyModeRecord(): ModeRecord {
  return { played: 0, wins: 0, losses: 0 };
}

export function defaultPlayerStats(displayName = ""): PlayerStats {
  return {
    displayName,
    level: 1,
    xp: 0,
    played: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    form: [],
    byMode: {},
    updatedAt: new Date(0).toISOString(),
  };
}

export function loadPlayerStats(): PlayerStats {
  if (typeof window === "undefined") {
    return defaultPlayerStats();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return defaultPlayerStats();
    }
    const parsed = JSON.parse(raw) as Partial<PlayerStats>;
    return {
      ...defaultPlayerStats(),
      ...parsed,
      form: Array.isArray(parsed.form)
        ? parsed.form.filter(
            (letter): letter is MatchResultLetter =>
              letter === "W" || letter === "D" || letter === "L"
          )
        : [],
      byMode:
        parsed.byMode && typeof parsed.byMode === "object" ? parsed.byMode : {},
    };
  } catch {
    return defaultPlayerStats();
  }
}

export function savePlayerStats(stats: PlayerStats): PlayerStats {
  const next = { ...stats, updatedAt: new Date().toISOString() };
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }
  return next;
}

export function recordMatchResult(
  current: PlayerStats,
  input: {
    result: MatchResultLetter;
    modeId?: string;
    displayName?: string;
  }
): PlayerStats {
  const form = [input.result, ...current.form].slice(0, MAX_FORM);
  let { wins, losses, draws } = current;
  if (input.result === "W") {
    wins += 1;
  } else if (input.result === "L") {
    losses += 1;
  } else {
    draws += 1;
  }

  const played = current.played + 1;
  let xpGain = 10;
  if (input.result === "W") {
    xpGain = 40;
  } else if (input.result === "D") {
    xpGain = 20;
  }
  const xp = current.xp + xpGain;
  const level = Math.max(1, Math.floor(xp / 250) + 1);

  const byMode = { ...current.byMode };
  if (input.modeId) {
    const prior = byMode[input.modeId] ?? emptyModeRecord();
    byMode[input.modeId] = {
      played: prior.played + 1,
      wins: prior.wins + (input.result === "W" ? 1 : 0),
      losses: prior.losses + (input.result === "L" ? 1 : 0),
    };
  }

  return savePlayerStats({
    ...current,
    displayName: input.displayName?.trim() || current.displayName,
    played,
    wins,
    losses,
    draws,
    form,
    xp,
    level,
    byMode,
  });
}

export function winRate(stats: PlayerStats): number {
  if (stats.played === 0) {
    return 0;
  }
  return Math.round((stats.wins / stats.played) * 100);
}

export function formString(stats: PlayerStats): string {
  if (stats.form.length === 0) {
    return "—";
  }
  return stats.form.join("/");
}
