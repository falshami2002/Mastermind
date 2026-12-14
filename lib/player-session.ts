import { ensureDisplayName } from "@/lib/display-names";

export type LobbyMembership = {
  id: string;
  code: string;
  playerId: string;
  isHost: boolean;
};

export type PlayerSession = {
  clientId: string;
  displayName: string;
  /** Auth user that claimed the current lobby seat, if any. */
  userId: string | null;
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

  let userId: string | null = null;
  if (typeof value.userId === "string" && isUuid(value.userId)) {
    ({ userId } = value);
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
    userId,
    lobby,
  };
}

export function defaultPlayerSession(
  partial?: Partial<Pick<PlayerSession, "displayName" | "lobby" | "userId">>
): PlayerSession {
  return {
    clientId: createClientId(),
    displayName: ensureDisplayName(partial?.displayName ?? ""),
    userId: partial?.userId ?? null,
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
    if (parsed.displayName.trim().length < 2) {
      const withGuest: PlayerSession = {
        ...parsed,
        displayName: ensureDisplayName(""),
      };
      savePlayerSession(withGuest);
      return withGuest;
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
    userId: session.userId,
    lobby: session.lobby,
  };
  window.localStorage.setItem(PLAYER_SESSION_KEY, JSON.stringify(next));
}

export function updatePlayerSession(
  patch: Partial<Pick<PlayerSession, "displayName" | "lobby" | "userId">>
): PlayerSession {
  const current = loadPlayerSession();
  const next: PlayerSession = {
    ...current,
    displayName:
      patch.displayName === undefined
        ? current.displayName
        : normalizeSessionDisplayName(patch.displayName),
    userId: patch.userId === undefined ? current.userId : patch.userId,
    lobby: patch.lobby === undefined ? current.lobby : patch.lobby,
  };
  savePlayerSession(next);
  return next;
}

export function clearLobbyMembership(): PlayerSession {
  return updatePlayerSession({ lobby: null, userId: null });
}

/** Resolve membership only by stable player id — never by display name. */
export function membershipFromLobby(
  lobby: {
    id: string;
    code: string;
    your_player_id?: string | null;
    players: Array<{
      id: string;
      is_host: boolean;
    }>;
  },
  playerId?: string | null
): LobbyMembership | null {
  const targetId = playerId || lobby.your_player_id || null;
  if (!targetId) {
    return null;
  }
  const me = lobby.players.find((player) => player.id === targetId);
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
