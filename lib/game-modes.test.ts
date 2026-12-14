import { describe, expect, it } from "vitest";
import { GAME_MODES, getGameMode, isGameModeId } from "@/lib/game-modes";

describe("game modes catalog", () => {
  it("includes the five SDS-style modes", () => {
    expect(GAME_MODES.map((mode) => mode.id)).toEqual([
      "lies",
      "buzzer",
      "what-do-you-know",
      "twenty-questions",
      "career-paths",
    ]);
  });

  it("resolves slugs", () => {
    expect(getGameMode("career-paths")?.name).toBe("Career Paths");
    expect(getGameMode("missing")).toBeUndefined();
    expect(isGameModeId("buzzer")).toBe(true);
    expect(isGameModeId("nope")).toBe(false);
  });
});
