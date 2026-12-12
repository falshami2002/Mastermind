import { describe, expect, it } from "vitest";
import { LobbyMutationError } from "@/lib/lobby-mutations";

describe("LobbyMutationError", () => {
  it("carries an HTTP status", () => {
    const error = new LobbyMutationError("Lobby is full.", 409);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe("Lobby is full.");
    expect(error.status).toBe(409);
  });
});
