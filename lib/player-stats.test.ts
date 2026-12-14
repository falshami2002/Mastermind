import { describe, expect, it } from "vitest";
import {
  defaultPlayerStats,
  formString,
  parsePlayerStatsPayload,
  recordMatchResult,
  winRate,
} from "@/lib/player-stats";

describe("player stats", () => {
  it("starts empty", () => {
    const stats = defaultPlayerStats();
    expect(stats.played).toBe(0);
    expect(formString(stats)).toBe("—");
    expect(winRate(stats)).toBe(0);
  });

  it("records results and mode splits without side effects", () => {
    let stats = defaultPlayerStats("Firas");
    stats = recordMatchResult(stats, { result: "W", modeId: "buzzer" });
    stats = recordMatchResult(stats, { result: "L", modeId: "lies" });
    stats = recordMatchResult(stats, { result: "W", modeId: "buzzer" });

    expect(stats.played).toBe(3);
    expect(stats.wins).toBe(2);
    expect(stats.losses).toBe(1);
    expect(stats.form).toEqual(["W", "L", "W"]);
    expect(stats.byMode.buzzer).toEqual({ played: 2, wins: 2, losses: 0 });
    expect(winRate(stats)).toBe(67);
  });

  it("parses supabase payloads", () => {
    const stats = parsePlayerStatsPayload(
      {
        display_name: "Alex",
        level: 2,
        xp: 260,
        played: 2,
        wins: 1,
        losses: 1,
        draws: 0,
        form: ["W", "L"],
        by_mode: { buzzer: { played: 2, wins: 1, losses: 1 } },
        updated_at: "2026-01-01T00:00:00.000Z",
      },
      "fallback"
    );
    expect(stats.displayName).toBe("Alex");
    expect(stats.level).toBe(2);
    expect(stats.form).toEqual(["W", "L"]);
    expect(stats.byMode.buzzer.wins).toBe(1);
  });
});
