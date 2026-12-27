import type { GameModeId } from "@/lib/game-modes";
import type { MatchPublic } from "@/lib/match-types";

type MatchResponse = {
  match?: MatchPublic;
  error?: string;
};

export class MatchApiError extends Error {
  match?: MatchPublic;

  constructor(message: string, match?: MatchPublic) {
    super(message);
    this.name = "MatchApiError";
    this.match = match;
  }
}

async function readMatch(
  path: string,
  init?: RequestInit
): Promise<MatchPublic> {
  const response = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const payload = (await response.json()) as MatchResponse;
  if (!(response.ok && payload.match)) {
    throw new MatchApiError(
      payload.error || `Request failed (${response.status})`,
      payload.match
    );
  }
  return payload.match;
}

export function startMatch(lobbyId: string, mode?: GameModeId) {
  return readMatch("/api/match/start", {
    method: "POST",
    body: JSON.stringify({ lobbyId, ...(mode ? { mode } : {}) }),
  });
}

export function getMatch(matchId: string) {
  return readMatch(`/api/match/${encodeURIComponent(matchId)}`);
}

export function tickMatchStream(matchId: string) {
  return readMatch(`/api/match/${encodeURIComponent(matchId)}/stream`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export async function getActiveMatchForLobby(
  lobbyId: string
): Promise<MatchPublic | null> {
  const response = await fetch(
    `/api/match/by-lobby/${encodeURIComponent(lobbyId)}`
  );
  const payload = (await response.json()) as MatchResponse;
  if (!response.ok) {
    throw new Error(payload.error || `Request failed (${response.status})`);
  }
  return payload.match ?? null;
}

export function buzzMatch(matchId: string, expectedVersion: number) {
  return readMatch(`/api/match/${encodeURIComponent(matchId)}/buzz`, {
    method: "POST",
    body: JSON.stringify({ expectedVersion }),
  });
}

export function answerMatch(matchId: string, answer: string) {
  return readMatch(`/api/match/${encodeURIComponent(matchId)}/answer`, {
    method: "POST",
    body: JSON.stringify({ answer }),
  });
}

export function revealMatchCrest(matchId: string) {
  return readMatch(`/api/match/${encodeURIComponent(matchId)}/reveal`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function advanceMatch(matchId: string) {
  return readMatch(`/api/match/${encodeURIComponent(matchId)}/advance`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function openMatchTurn(matchId: string, targetPlayerId?: string) {
  return readMatch(`/api/match/${encodeURIComponent(matchId)}/open-turn`, {
    method: "POST",
    body: JSON.stringify({ targetPlayerId }),
  });
}

export function raiseMatchBid(matchId: string) {
  return readMatch(`/api/match/${encodeURIComponent(matchId)}/bid`, {
    method: "POST",
    body: JSON.stringify({ action: "raise" }),
  });
}

export function challengeMatchBid(matchId: string) {
  return readMatch(`/api/match/${encodeURIComponent(matchId)}/bid`, {
    method: "POST",
    body: JSON.stringify({ action: "challenge" }),
  });
}

export function proveMatchBid(matchId: string) {
  return readMatch(`/api/match/${encodeURIComponent(matchId)}/bid`, {
    method: "POST",
    body: JSON.stringify({ action: "prove" }),
  });
}

export function passMatchTurn(matchId: string) {
  return readMatch(`/api/match/${encodeURIComponent(matchId)}/pass`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function resolveMatchTimeout(matchId: string) {
  return readMatch(`/api/match/${encodeURIComponent(matchId)}/timeout`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}
