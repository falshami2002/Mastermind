import type { PlayerStats } from "@/lib/player-stats";
import { parsePlayerStatsPayload } from "@/lib/player-stats";

type StatsResponse = {
  stats?: unknown;
  error?: string;
};

export class ProfileApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ProfileApiError";
    this.status = status;
  }
}

export async function fetchMyProfileStats(): Promise<PlayerStats> {
  const response = await fetch("/api/profile/stats");
  const payload = (await response.json()) as StatsResponse;
  if (!response.ok) {
    throw new ProfileApiError(
      payload.error || `Request failed (${response.status})`,
      response.status
    );
  }
  return parsePlayerStatsPayload(payload.stats);
}
