import type { GameModeId } from "@/lib/game-modes";
import { isGameModeId } from "@/lib/game-modes";

export type ModeVoteMap = Record<string, string>;
export type SeriesScoreMap = Record<string, number>;
export type SeriesStyle = "votes" | "playlist";

/** Join-order list of two modes once every seat has voted; otherwise null. */
export function buildQueuedModes(
  players: Array<{ id: string; joined_at: string }>,
  votes: ModeVoteMap
): GameModeId[] | null {
  if (players.length !== 2) {
    return null;
  }

  const ordered = [...players].sort((a, b) =>
    a.joined_at.localeCompare(b.joined_at)
  );
  const modes: GameModeId[] = [];
  for (const player of ordered) {
    const raw = votes[player.id];
    if (!(raw && isGameModeId(raw))) {
      return null;
    }
    modes.push(raw);
  }
  return modes;
}

export function parseSeriesModes(
  modes: string[] | null | undefined
): GameModeId[] {
  if (!modes?.length) {
    return [];
  }
  const out: GameModeId[] = [];
  for (const raw of modes) {
    if (!isGameModeId(raw)) {
      return [];
    }
    out.push(raw);
  }
  return out;
}

export function nextQueuedMode(
  queuedModes: string[] | null | undefined,
  seriesIndex: number,
  needsSuddenDeath = false
): GameModeId | null {
  if (needsSuddenDeath) {
    return "buzzer";
  }
  const modes = parseSeriesModes(queuedModes);
  if (!modes.length) {
    return null;
  }
  if (seriesIndex < 0 || seriesIndex >= modes.length) {
    return null;
  }
  return modes[seriesIndex] ?? null;
}

export function seriesScoresTied(
  scores: SeriesScoreMap | null | undefined,
  playerIds: string[]
): boolean {
  if (playerIds.length !== 2) {
    return false;
  }
  const [a, b] = playerIds;
  if (!(a && b)) {
    return false;
  }
  return (scores?.[a] ?? 0) === (scores?.[b] ?? 0);
}

export function modeDisplayName(modeId: string): string {
  if (!isGameModeId(modeId)) {
    return modeId;
  }
  const labels: Record<GameModeId, string> = {
    lies: "Lies",
    buzzer: "Buzzer",
    "what-do-you-know": "What Do You Know",
    "twenty-questions": "20 Questions",
    "career-paths": "Career Paths",
  };
  return labels[modeId];
}

export function seriesLabel(input: {
  queuedModes: string[] | null | undefined;
  seriesIndex: number;
  needsSuddenDeath?: boolean;
}): string | null {
  const { queuedModes, seriesIndex, needsSuddenDeath = false } = input;
  if (needsSuddenDeath) {
    return "Series tied — sudden death Buzzer until someone scores.";
  }
  const modes = parseSeriesModes(queuedModes);
  if (!modes.length) {
    return null;
  }
  const names = modes.map(modeDisplayName);
  if (seriesIndex >= modes.length) {
    return `Series complete (${names.join(" → ")}). Set modes again.`;
  }
  if (seriesIndex > 0) {
    return `Next up: ${names[seriesIndex]} (${seriesIndex + 1}/${names.length})`;
  }
  if (names.length === 1) {
    return `Playing ${names[0]}`;
  }
  return `Playing ${names.join(" → ")}`;
}

export function togglePlaylistMode(
  current: GameModeId[],
  mode: GameModeId
): GameModeId[] {
  if (current.includes(mode)) {
    return current.filter((id) => id !== mode);
  }
  return [...current, mode];
}
