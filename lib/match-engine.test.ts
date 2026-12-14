import { describe, expect, it } from "vitest";
import {
  advanceAfterBetween,
  answersMatch,
  applyQuestion,
  claimBuzz,
  openAnswerFor,
  submitAnswer,
} from "@/lib/match-engine";
import type { MatchRow, QuestionBankRow } from "@/lib/match-types";

function baseMatch(): MatchRow {
  return {
    id: "m1",
    lobby_id: "l1",
    mode: "buzzer",
    status: "active",
    phase: "open",
    question_index: 0,
    question_total: 2,
    prompt_text: "Who won?",
    prompt_payload: {},
    answer_key: "Lionel Messi",
    buzz_player_id: null,
    answering_player_id: null,
    phase_ends_at: null,
    version: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    players: [
      {
        id: "p1",
        match_id: "m1",
        lobby_player_id: "lp1",
        user_id: "u1",
        display_name: "A",
        seat: 0,
        score: 0,
      },
      {
        id: "p2",
        match_id: "m1",
        lobby_player_id: "lp2",
        user_id: "u2",
        display_name: "B",
        seat: 1,
        score: 0,
      },
    ],
  };
}

describe("match engine", () => {
  it("normalizes answers and allows surnames", () => {
    expect(answersMatch("messi", "Lionel Messi|Messi")).toBe(true);
    expect(answersMatch("Lionel Messi", "lionel messi")).toBe(true);
    expect(answersMatch("Ronaldo", "Lionel Messi")).toBe(false);
    expect(answersMatch("united", "Manchester United|Man United")).toBe(false);
    expect(answersMatch("Man United", "Manchester United|Man United")).toBe(
      true
    );
    expect(answersMatch("van dijk", "Virgil van Dijk|van Dijk")).toBe(true);
    expect(answersMatch("oleary", "David O'Leary|O'Leary|Oleary")).toBe(true);
  });

  it("tracks used question ids and blocks open-turn on buzz modes", () => {
    const first = applyQuestion(
      baseMatch(),
      {
        id: "q1",
        mode: "buzzer",
        prompt_text: "Q1",
        answer_key: "A",
        payload: {},
      },
      0
    );
    expect(first.prompt_payload.used_question_ids).toEqual(["q1"]);
    expect(() => openAnswerFor(first, "p1")).toThrow("Use buzz for this mode.");
  });

  it("buzz then correct answer scores", () => {
    let match = baseMatch();
    match = claimBuzz(match, "p1");
    expect(match.phase).toBe("answering");
    match = submitAnswer(match, "p1", "Messi");
    expect(match.phase).toBe("between");
    expect(match.players[0]?.score).toBe(1);
  });

  it("wrong buzzer answer opens steal", () => {
    let match = baseMatch();
    match = claimBuzz(match, "p1");
    match = submitAnswer(match, "p1", "wrong");
    expect(match.phase).toBe("steal");
    expect(match.answering_player_id).toBe("p2");
    match = submitAnswer(match, "p2", "Messi");
    expect(match.players[1]?.score).toBe(1);
    expect(match.phase).toBe("between");
  });

  it("advances through questions then finishes", () => {
    let match = baseMatch();
    match = claimBuzz(match, "p1");
    match = submitAnswer(match, "p1", "Messi");
    const nextQ: QuestionBankRow = {
      id: "q2",
      mode: "buzzer",
      prompt_text: "Next?",
      answer_key: "Roma",
      payload: {},
    };
    match = advanceAfterBetween(match, nextQ);
    expect(match.question_index).toBe(1);
    expect(match.phase).toBe("open");
    match = claimBuzz(match, "p2");
    match = submitAnswer(match, "p2", "Roma");
    match = advanceAfterBetween(match, null);
    expect(match.status).toBe("finished");
    expect(match.phase).toBe("finished");
  });

  it("applies career path reveal payload", () => {
    const match = applyQuestion(
      { ...baseMatch(), mode: "career-paths" },
      {
        id: "c1",
        mode: "career-paths",
        prompt_text: "Active",
        answer_key: "Haaland",
        payload: {
          activeOrRetired: "active",
          crests: ["A", "B", "C"],
        },
      },
      0
    );
    expect(match.prompt_payload.revealed).toBe(0);
    expect(match.phase).toBe("open");
  });
});
