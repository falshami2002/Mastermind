import type { GameModeId } from "@/lib/game-modes";
import type { LobbyWithPlayers } from "@/lib/supabase/types";

export type MatchmakingResult = {
  matched: boolean;
  waiting: boolean;
  lobby: LobbyWithPlayers | null;
};

type MatchmakingResponse = MatchmakingResult & { error?: string };
type LobbyResponse = { lobby?: LobbyWithPlayers; error?: string };

export async function enqueueMatchmaking(
  displayName: string,
  clientId: string
): Promise<MatchmakingResult> {
  const response = await fetch("/api/matchmaking/enqueue", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ displayName, clientId }),
  });
  const payload = (await response.json()) as MatchmakingResponse;
  if (!response.ok) {
    throw new Error(payload.error || `Request failed (${response.status})`);
  }
  return {
    matched: Boolean(payload.matched),
    waiting: Boolean(payload.waiting),
    lobby: payload.lobby ?? null,
  };
}

export async function cancelMatchmaking(): Promise<void> {
  const response = await fetch("/api/matchmaking/cancel", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  const payload = (await response.json()) as { error?: string };
  if (!response.ok) {
    throw new Error(payload.error || `Request failed (${response.status})`);
  }
}

export async function getMatchmakingStatus(): Promise<MatchmakingResult> {
  const response = await fetch("/api/matchmaking/status");
  const payload = (await response.json()) as MatchmakingResponse;
  if (!response.ok) {
    throw new Error(payload.error || `Request failed (${response.status})`);
  }
  return {
    matched: Boolean(payload.matched),
    waiting: Boolean(payload.waiting),
    lobby: payload.lobby ?? null,
  };
}

export async function castModeVote(
  lobbyId: string,
  mode: GameModeId
): Promise<LobbyWithPlayers> {
  const response = await fetch("/api/lobby/vote-mode", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lobbyId, mode }),
  });
  const payload = (await response.json()) as LobbyResponse;
  if (!(response.ok && payload.lobby)) {
    throw new Error(payload.error || `Request failed (${response.status})`);
  }
  return payload.lobby;
}

export async function setSeriesModes(
  lobbyId: string,
  modes: GameModeId[]
): Promise<LobbyWithPlayers> {
  const response = await fetch("/api/lobby/series-modes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lobbyId, modes }),
  });
  const payload = (await response.json()) as LobbyResponse;
  if (!(response.ok && payload.lobby)) {
    throw new Error(payload.error || `Request failed (${response.status})`);
  }
  return payload.lobby;
}
