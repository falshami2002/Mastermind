export type LobbyMembership = {
  id: string;
  code: string;
  playerId: string;
  isHost: boolean;
};

export type PlayerSession = {
  clientId: string;
  displayName: string;
  lobby: LobbyMembership | null;
};

export const PLAYER_SESSION_KEY = "mastermind.playerSession.v1";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export function createClientId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  throw new Error("crypto.randomUUID is required for player sessions.");
}

export function normalizeSessionDisplayName(name: string): string {
  return name.trim().replace(/\s+/gu, " ").slice(0, 24);
}

export function parsePlayerSession(raw: unknown): PlayerSession | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const value = raw as Partial<PlayerSession>;
  if (typeof value.clientId !== "string" || !isUuid(value.clientId)) {
    return null;
  }
  if (typeof value.displayName !== "string") {
    return null;
  }

  let lobby: LobbyMembership | null = null;
  if (value.lobby && typeof value.lobby === "object") {
    const membership = value.lobby as Partial<LobbyMembership>;
    if (
      typeof membership.id === "string" &&
      isUuid(membership.id) &&
      typeof membership.code === "string" &&
      membership.code.length >= 4 &&
      typeof membership.playerId === "string" &&
      isUuid(membership.playerId) &&
      typeof membership.isHost === "boolean"
    ) {
      lobby = {
        id: membership.id,
        code: membership.code.toUpperCase(),
        playerId: membership.playerId,
        isHost: membership.isHost,
      };
    }
  }

  return {
    clientId: value.clientId,
    displayName: normalizeSessionDisplayName(value.displayName),
    lobby,
  };
}

export function defaultPlayerSession(
  partial?: Partial<Pick<PlayerSession, "displayName" | "lobby">>
): PlayerSession {
  return {
    clientId: createClientId(),
    displayName: normalizeSessionDisplayName(partial?.displayName ?? ""),
    lobby: partial?.lobby ?? null,
  };
}

export function loadPlayerSession(): PlayerSession {
  if (typeof window === "undefined") {
    return defaultPlayerSession();
  }

  try {
    const raw = window.localStorage.getItem(PLAYER_SESSION_KEY);
    if (!raw) {
      const fresh = defaultPlayerSession();
      savePlayerSession(fresh);
      return fresh;
    }
    const parsed = parsePlayerSession(JSON.parse(raw) as unknown);
    if (!parsed) {
      const fresh = defaultPlayerSession();
      savePlayerSession(fresh);
      return fresh;
    }
    return parsed;
  } catch {
    const fresh = defaultPlayerSession();
    savePlayerSession(fresh);
    return fresh;
  }
}

export function savePlayerSession(session: PlayerSession): void {
  if (typeof window === "undefined") {
    return;
  }
  const next: PlayerSession = {
    clientId: session.clientId,
    displayName: normalizeSessionDisplayName(session.displayName),
    lobby: session.lobby,
  };
  window.localStorage.setItem(PLAYER_SESSION_KEY, JSON.stringify(next));
}

export function updatePlayerSession(
  patch: Partial<Pick<PlayerSession, "displayName" | "lobby">>
): PlayerSession {
  const current = loadPlayerSession();
  const next: PlayerSession = {
    ...current,
    displayName:
      patch.displayName === undefined
        ? current.displayName
        : normalizeSessionDisplayName(patch.displayName),
    lobby: patch.lobby === undefined ? current.lobby : patch.lobby,
  };
  savePlayerSession(next);
  return next;
}

export function clearLobbyMembership(): PlayerSession {
  return updatePlayerSession({ lobby: null });
}

export function membershipFromLobby(
  lobby: {
    id: string;
    code: string;
    players: Array<{
      id: string;
      client_id?: string | null;
      display_name: string;
      is_host: boolean;
    }>;
  },
  clientId: string,
  displayName: string
): LobbyMembership | null {
  const normalized = normalizeSessionDisplayName(displayName).toLowerCase();
  const me =
    lobby.players.find((player) => player.client_id === clientId) ??
    lobby.players.find(
      (player) => player.display_name.toLowerCase() === normalized
    );

  if (!me) {
    return null;
  }
  return {
    id: lobby.id,
    code: lobby.code,
    playerId: me.id,
    isHost: me.is_host,
  };
}
