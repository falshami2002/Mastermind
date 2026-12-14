import type { PlayerStats } from "@/lib/player-stats";
import {
  defaultPlayerStats,
  parsePlayerStatsPayload,
} from "@/lib/player-stats";

type StatsResponse = {
  stats?: unknown;
  error?: string;
};

export async function fetchMyProfileStats(): Promise<PlayerStats> {
  const response = await fetch("/api/profile/stats");
  const payload = (await response.json()) as StatsResponse;
  if (response.status === 401) {
    return defaultPlayerStats();
  }
  if (!response.ok) {
    throw new Error(payload.error || `Request failed (${response.status})`);
  }
  return parsePlayerStatsPayload(payload.stats);
}
