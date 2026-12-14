/**
 * Profile / form helpers. Persistence lives in Supabase (`player_stats`);
 * guests see empty defaults and never write W/L locally.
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

const MAX_FORM = 8;
const LEGACY_STORAGE_KEY = "mastermind.playerStats.v1";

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

/** Drop the old browser form cache; stats are server-side for signed-in users. */
export function clearLegacyLocalStats(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // Ignore quota / private-mode failures.
  }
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

  return {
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
    updatedAt: new Date().toISOString(),
  };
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

export function parsePlayerStatsPayload(
  payload: unknown,
  fallbackName = ""
): PlayerStats {
  if (!payload || typeof payload !== "object") {
    return defaultPlayerStats(fallbackName);
  }
  const row = payload as Record<string, unknown>;
  const formRaw = row.form;
  const form = Array.isArray(formRaw)
    ? formRaw.filter(
        (letter): letter is MatchResultLetter =>
          letter === "W" || letter === "D" || letter === "L"
      )
    : [];

  const byModeRaw = row.by_mode;
  const byMode: Record<string, ModeRecord> = {};
  if (byModeRaw && typeof byModeRaw === "object" && !Array.isArray(byModeRaw)) {
    for (const [modeId, value] of Object.entries(
      byModeRaw as Record<string, unknown>
    )) {
      if (!value || typeof value !== "object") {
        continue;
      }
      const entry = value as Record<string, unknown>;
      byMode[modeId] = {
        played: Number(entry.played) || 0,
        wins: Number(entry.wins) || 0,
        losses: Number(entry.losses) || 0,
      };
    }
  }

  const displayName =
    typeof row.display_name === "string" && row.display_name.trim()
      ? row.display_name.trim()
      : fallbackName;

  return {
    displayName,
    level: Math.max(1, Number(row.level) || 1),
    xp: Math.max(0, Number(row.xp) || 0),
    played: Math.max(0, Number(row.played) || 0),
    wins: Math.max(0, Number(row.wins) || 0),
    losses: Math.max(0, Number(row.losses) || 0),
    draws: Math.max(0, Number(row.draws) || 0),
    form,
    byMode,
    updatedAt:
      typeof row.updated_at === "string"
        ? row.updated_at
        : new Date(0).toISOString(),
  };
}
