import { describe, expect, it } from "vitest";
import { applyLiveStream, sanitizePublicMatch } from "@/lib/match-public";
import type { MatchPublic } from "@/lib/match-types";

function buzzerOpen(startedAt: string): MatchPublic {
  return {
    id: "m1",
    lobby_id: "l1",
    mode: "buzzer",
    status: "active",
    phase: "open",
    question_index: 0,
    question_total: 10,
    prompt_text: "Who scored the winner",
    prompt_payload: {
      words: ["Who", "scored", "the", "winner"],
      stream_started_at: startedAt,
    },
    buzz_player_id: null,
    answering_player_id: null,
    phase_ends_at: null,
    version: 1,
    created_at: startedAt,
    updated_at: startedAt,
    players: [],
  };
}

describe("sanitizePublicMatch", () => {
  it("hides future buzzer words while the prompt is streaming", () => {
    const started = "2026-01-01T00:00:00.000Z";
    const open = sanitizePublicMatch(buzzerOpen(started), Date.parse(started));
    expect(open.prompt_text).toBe("Who");
    expect(open.prompt_payload.words).toEqual(["Who"]);
    expect(open.prompt_payload.stream_complete).toBe(false);
    expect(JSON.stringify(open)).not.toContain("winner");
  });

  it("reveals the full buzzer prompt after the stream finishes", () => {
    const started = "2026-01-01T00:00:00.000Z";
    const open = sanitizePublicMatch(
      buzzerOpen(started),
      Date.parse(started) + 10_000
    );
    expect(open.prompt_text).toBe("Who scored the winner");
    expect(open.prompt_payload.stream_complete).toBe(true);
  });

  it("hides unrevealed career clubs", () => {
    const match: MatchPublic = {
      ...buzzerOpen(new Date().toISOString()),
      mode: "career-paths",
      prompt_text: "Active or retired: Active",
      prompt_payload: {
        crests: ["Bondy", "Monaco", "Paris Saint-Germain", "Real Madrid"],
        revealed: 0,
      },
    };
    const open = sanitizePublicMatch(match);
    expect(open.prompt_payload.crests).toEqual(["Bondy"]);
    expect(JSON.stringify(open)).not.toContain("Real Madrid");
    const next = sanitizePublicMatch({
      ...match,
      prompt_payload: { ...match.prompt_payload, revealed: 1 },
    });
    expect(next.prompt_payload.crests).toEqual(["Bondy", "Monaco"]);
  });

  it("applies a live stream snapshot onto the board", () => {
    const started = "2026-01-01T00:00:00.000Z";
    const board = applyLiveStream(
      sanitizePublicMatch(buzzerOpen(started), Date.parse(started)),
      {
        visible_prompt: "Who scored",
        visible_crests: [],
        stream_complete: false,
        revealed: 0,
      }
    );
    expect(board.prompt_text).toBe("Who scored");
  });
});
