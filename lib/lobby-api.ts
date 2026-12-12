import type { LeaveLobbyResult, LobbyWithPlayers } from "@/lib/supabase/types";

type LobbyResponse = {
  lobby?: LobbyWithPlayers;
  error?: string;
};

async function postLobby(
  path: string,
  body: Record<string, unknown>
): Promise<LobbyWithPlayers> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const payload = (await response.json()) as LobbyResponse;
  if (!(response.ok && payload.lobby)) {
    throw new Error(payload.error || `Request failed (${response.status})`);
  }
  return payload.lobby;
}

export function createLobby(
  displayName: string,
  clientId: string,
  maxPlayers = 4
) {
  return postLobby("/api/create-lobby", { displayName, maxPlayers, clientId });
}

export function joinLobby(code: string, displayName: string, clientId: string) {
  return postLobby("/api/join-lobby", { code, displayName, clientId });
}

export async function leaveLobby(
  lobbyId: string,
  clientId: string
): Promise<LeaveLobbyResult> {
  const response = await fetch("/api/leave-lobby", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lobbyId, clientId }),
  });

  const payload = (await response.json()) as LeaveLobbyResult & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(payload.error || `Request failed (${response.status})`);
  }
  return payload;
}

export async function getLobby(code: string): Promise<LobbyWithPlayers> {
  const response = await fetch(`/api/lobby/${encodeURIComponent(code)}`);
  const payload = (await response.json()) as LobbyResponse;
  if (!(response.ok && payload.lobby)) {
    throw new Error(payload.error || `Request failed (${response.status})`);
  }
  return payload.lobby;
}

/** Auth-bound seat restore — null when the signed-in user has no open lobby. */
export async function getMyActiveLobby(): Promise<LobbyWithPlayers | null> {
  const response = await fetch("/api/my-lobby");
  const payload = (await response.json()) as LobbyResponse;
  if (response.status === 401) {
    return null;
  }
  if (!response.ok) {
    throw new Error(payload.error || `Request failed (${response.status})`);
  }
  return payload.lobby ?? null;
}
