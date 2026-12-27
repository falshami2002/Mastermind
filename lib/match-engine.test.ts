import { describe, expect, it } from "vitest";
import {
  advanceAfterBetween,
  answersMatch,
  applyQuestion,
  challengeBid,
  claimBuzz,
  countListedAnswers,
  openAnswerFor,
  raiseBid,
  resolvePhaseTimeout,
  revealNextCrest,
  splitPromptWords,
  startProve,
  submitAnswer,
  usePass,
  visibleBuzzerPrompt,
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
    expect(first.prompt_payload.words).toEqual(["Q1"]);
    expect(first.prompt_payload.stream_started_at).toBeTruthy();
    expect(first.phase_ends_at).toBeTruthy();
    expect(() => openAnswerFor(first, "p1")).toThrow("Use buzz for this mode.");
  });

  it("streams buzzer words over time", () => {
    const started = "2026-01-01T00:00:00.000Z";
    const match = {
      ...baseMatch(),
      prompt_text: "Who scored the winner",
      prompt_payload: {
        words: splitPromptWords("Who scored the winner"),
        stream_started_at: started,
      },
    };
    expect(visibleBuzzerPrompt(match, Date.parse(started))).toBe("Who");
    expect(visibleBuzzerPrompt(match, Date.parse(started) + 500)).toBe(
      "Who scored"
    );
    expect(visibleBuzzerPrompt(match, Date.parse(started) + 10_000)).toBe(
      "Who scored the winner"
    );
    expect(
      visibleBuzzerPrompt({ ...match, phase: "answering" }, Date.parse(started))
    ).toBe("Who scored the winner");
  });

  it("buzz then correct answer scores", () => {
    let match = baseMatch();
    match = claimBuzz(match, "p1");
    expect(match.phase).toBe("answering");
    expect(match.phase_ends_at).toBeTruthy();
    match = submitAnswer(match, "p1", "Messi");
    expect(match.phase).toBe("between");
    expect(match.phase_ends_at).toBeTruthy();
    expect(match.players[0]?.score).toBe(1);
  });

  it("wrong buzzer answer opens steal", () => {
    let match = baseMatch();
    match = claimBuzz(match, "p1");
    match = submitAnswer(match, "p1", "wrong");
    expect(match.phase).toBe("steal");
    expect(match.answering_player_id).toBe("p2");
    expect(match.phase_ends_at).toBeTruthy();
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
    expect(match.phase_ends_at).toBeTruthy();
    const shortened = new Date(Date.now() + 1000).toISOString();
    const revealed = revealNextCrest({
      ...match,
      phase_ends_at: shortened,
    });
    expect(revealed.prompt_payload.revealed).toBe(1);
    expect(Date.parse(revealed.phase_ends_at ?? "")).toBeGreaterThan(
      Date.parse(shortened)
    );
    expect(() =>
      revealNextCrest({
        ...match,
        phase_ends_at: new Date(Date.now() - 1000).toISOString(),
      })
    ).toThrow("Timer expired. Refresh and try again.");
  });

  it("times out idle Lies bidding into between", () => {
    let match = applyQuestion(
      { ...baseMatch(), mode: "lies" },
      {
        id: "l0",
        mode: "lies",
        prompt_text: "How many?",
        answer_key: "3",
        payload: {},
      },
      0
    );
    match = {
      ...match,
      phase_ends_at: new Date(Date.now() - 1000).toISOString(),
    };
    match = resolvePhaseTimeout(match);
    expect(match.phase).toBe("between");
    expect(match.phase_ends_at).toBeTruthy();
    expect(match.players[0]?.score).toBe(0);
  });

  it("awards an unchallenged Lies bid when the open clock expires", () => {
    let match = applyQuestion(
      { ...baseMatch(), mode: "lies" },
      {
        id: "l3",
        mode: "lies",
        prompt_text: "How many?",
        answer_key: "3",
        payload: {},
      },
      0
    );
    match = raiseBid(match, "p1");
    match = {
      ...match,
      phase_ends_at: new Date(Date.now() - 1000).toISOString(),
    };
    match = resolvePhaseTimeout(match);
    expect(match.phase).toBe("between");
    expect(match.players[0]?.score).toBe(1);
  });

  it("rejects a late answer after the clock expires", () => {
    let match = claimBuzz(baseMatch(), "p1");
    match = {
      ...match,
      phase_ends_at: new Date(Date.now() - 1000).toISOString(),
    };
    expect(() => submitAnswer(match, "p1", "Messi")).toThrow(
      "Answer window expired."
    );
  });

  it("times out unanswered buzzer turns into a steal", () => {
    let match = claimBuzz(baseMatch(), "p1");
    match = {
      ...match,
      phase_ends_at: new Date(Date.now() - 1000).toISOString(),
    };
    match = resolvePhaseTimeout(match);
    expect(match.phase).toBe("steal");
    expect(match.answering_player_id).toBe("p2");
  });

  it("runs Lies bid → challenge → prove list", () => {
    let match = applyQuestion(
      { ...baseMatch(), mode: "lies", question_total: 5 },
      {
        id: "l1",
        mode: "lies",
        prompt_text: "How many clubs?",
        answer_key: "3",
        payload: { bid: 0 },
      },
      0
    );
    expect(match.phase).toBe("open");
    expect(match.phase_ends_at).toBeTruthy();
    match = raiseBid(match, "p1");
    match = raiseBid(match, "p2");
    expect(match.prompt_payload.bid).toBe(2);
    expect(match.prompt_payload.bidder_id).toBe("p2");
    match = challengeBid(match, "p1");
    expect(match.phase).toBe("answering");
    expect(match.answering_player_id).toBe("p2");
    expect(countListedAnswers("Arsenal, Chelsea")).toBe(2);
    match = submitAnswer(match, "p2", "Arsenal, Chelsea");
    expect(match.players[1]?.score).toBe(1);
    expect(match.phase).toBe("between");
  });

  it("Lies prove miss awards opponent", () => {
    let match = applyQuestion(
      { ...baseMatch(), mode: "lies" },
      {
        id: "l2",
        mode: "lies",
        prompt_text: "How many?",
        answer_key: "5",
        payload: {},
      },
      0
    );
    match = raiseBid(match, "p1");
    match = raiseBid(match, "p1");
    match = startProve(match, "p1");
    match = submitAnswer(match, "p1", "only one");
    expect(match.players[0]?.score).toBe(0);
    expect(match.players[1]?.score).toBe(1);
  });

  it("runs WDYK lives, pass, and timeout", () => {
    let match = applyQuestion(
      { ...baseMatch(), mode: "what-do-you-know" },
      {
        id: "w1",
        mode: "what-do-you-know",
        prompt_text: "Category: Ballon d'Or",
        answer_key: "category",
        payload: { category: "Ballon d'Or" },
      },
      0
    );
    expect(match.phase).toBe("answering");
    expect(match.answering_player_id).toBe("p1");
    expect(match.prompt_payload.lives?.p1).toBe(3);
    match = submitAnswer(match, "p1", "Messi");
    expect(match.answering_player_id).toBe("p2");
    match = usePass(match, "p2");
    expect(match.prompt_payload.passes?.p2).toBe(0);
    expect(match.answering_player_id).toBe("p1");
    match = {
      ...match,
      phase_ends_at: new Date(Date.now() - 1000).toISOString(),
    };
    match = resolvePhaseTimeout(match);
    expect(match.prompt_payload.lives?.p1).toBe(2);
    expect(match.answering_player_id).toBe("p2");
  });

  it("opens 20Q battery turns with timer", () => {
    const match = applyQuestion(
      { ...baseMatch(), mode: "twenty-questions", question_total: 10 },
      {
        id: "t1",
        mode: "twenty-questions",
        prompt_text: "Who won?",
        answer_key: "Italy",
        payload: {},
      },
      0
    );
    expect(match.phase).toBe("answering");
    expect(match.answering_player_id).toBe("p1");
    expect(match.phase_ends_at).toBeTruthy();
    expect(() => openAnswerFor(match, "p1")).toThrow(
      "Turns open automatically in this mode."
    );
  });
});
