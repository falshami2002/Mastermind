import { describe, expect, it } from "vitest";
import {
  createClientId,
  isUuid,
  membershipFromLobby,
  normalizeSessionDisplayName,
  parsePlayerSession,
} from "@/lib/player-session";

describe("player-session", () => {
  it("creates and validates uuids", () => {
    const id = createClientId();
    expect(isUuid(id)).toBe(true);
  });

  it("normalizes display names", () => {
    expect(normalizeSessionDisplayName("  Firas   Al  ")).toBe("Firas Al");
    expect(normalizeSessionDisplayName("a".repeat(40))).toHaveLength(24);
  });

  it("parses a valid session payload", () => {
    const clientId = createClientId();
    const playerId = createClientId();
    const lobbyId = createClientId();
    const parsed = parsePlayerSession({
      clientId,
      displayName: "  Alex ",
      lobby: {
        id: lobbyId,
        code: "abc123",
        playerId,
        isHost: false,
      },
    });

    expect(parsed).toEqual({
      clientId,
      displayName: "Alex",
      userId: null,
      lobby: {
        id: lobbyId,
        code: "ABC123",
        playerId,
        isHost: false,
      },
    });
  });

  it("keeps auth userId when present", () => {
    const clientId = createClientId();
    const userId = createClientId();
    const parsed = parsePlayerSession({
      clientId,
      displayName: "Alex",
      userId,
      lobby: null,
    });
    expect(parsed?.userId).toBe(userId);
  });

  it("rejects invalid session payloads", () => {
    expect(parsePlayerSession(null)).toBeNull();
    expect(
      parsePlayerSession({ clientId: "nope", displayName: "A" })
    ).toBeNull();
  });

  it("finds membership by player id only", () => {
    const playerId = createClientId();
    const membership = membershipFromLobby(
      {
        id: createClientId(),
        code: "ABCD12",
        your_player_id: playerId,
        players: [
          {
            id: playerId,
            is_host: true,
          },
          {
            id: createClientId(),
            is_host: false,
          },
        ],
      },
      null
    );

    expect(membership?.isHost).toBe(true);
    expect(membership?.playerId).toBe(playerId);
    expect(membership?.code).toBe("ABCD12");
  });

  it("does not match by display name", () => {
    const membership = membershipFromLobby(
      {
        id: createClientId(),
        code: "ABCD12",
        players: [
          {
            id: createClientId(),
            is_host: true,
          },
        ],
      },
      null
    );
    expect(membership).toBeNull();
  });
});
