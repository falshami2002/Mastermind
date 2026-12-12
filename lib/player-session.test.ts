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
      lobby: {
        id: lobbyId,
        code: "ABC123",
        playerId,
        isHost: false,
      },
    });
  });

  it("rejects invalid session payloads", () => {
    expect(parsePlayerSession(null)).toBeNull();
    expect(
      parsePlayerSession({ clientId: "nope", displayName: "A" })
    ).toBeNull();
  });

  it("finds membership by client id first", () => {
    const clientId = createClientId();
    const membership = membershipFromLobby(
      {
        id: createClientId(),
        code: "ABCD12",
        players: [
          {
            id: createClientId(),
            client_id: clientId,
            display_name: "Alex",
            is_host: true,
          },
        ],
      },
      clientId,
      "Someone Else"
    );

    expect(membership?.isHost).toBe(true);
    expect(membership?.code).toBe("ABCD12");
  });
});
