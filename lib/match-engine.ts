import type { GameModeId } from "@/lib/game-modes";
import type {
  MatchPhase,
  MatchPromptPayload,
  MatchPublic,
  MatchRow,
  QuestionBankRow,
} from "@/lib/match-types";

export class MatchEngineError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "MatchEngineError";
    this.status = status;
  }
}

export function normalizeAnswer(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/gu, "")
    .replace(/[^a-z0-9\s]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

const WEAK_LAST_TOKENS = new Set([
  "united",
  "city",
  "town",
  "athletic",
  "atletico",
  "real",
  "fc",
  "cf",
  "sc",
  "ac",
]);

/**
 * Exact normalized match, or pipe-aliases in the key (`Lionel Messi|Messi`).
 * Single-token surnames are allowed only when that token is not a weak club word.
 */
export function answersMatch(submitted: string, key: string): boolean {
  const left = normalizeAnswer(submitted);
  if (!left) {
    return false;
  }
  const aliases = key
    .split("|")
    .map((part) => normalizeAnswer(part))
    .filter(Boolean);
  for (const alias of aliases) {
    if (left === alias) {
      return true;
    }
    const parts = alias.split(" ");
    if (
      parts.length > 1 &&
      left === parts.at(-1) &&
      !WEAK_LAST_TOKENS.has(left) &&
      left.length >= 4
    ) {
      return true;
    }
  }
  return false;
}

export function questionTotalForMode(mode: GameModeId): number {
  if (mode === "buzzer") {
    return 10;
  }
  if (mode === "twenty-questions") {
    // Match the seed pack size; grow this when the bank grows.
    return 10;
  }
  if (mode === "career-paths") {
    return 5;
  }
  if (mode === "lies") {
    return 5;
  }
  return 5;
}

export function toPublicMatch(
  match: MatchRow,
  viewerUserId?: string | null
): MatchPublic {
  const { answer_key: _answerKey, ...rest } = match;
  const yourPlayer =
    viewerUserId === null || viewerUserId === undefined
      ? null
      : (match.players.find((player) => player.user_id === viewerUserId)?.id ??
        null);
  return {
    ...rest,
    your_player_id: yourPlayer,
  };
}

function opponentPlayerId(match: MatchRow, playerId: string): string | null {
  return match.players.find((player) => player.id !== playerId)?.id ?? null;
}

function bumpScore(match: MatchRow, playerId: string): MatchRow {
  return {
    ...match,
    players: match.players.map((player) =>
      player.id === playerId ? { ...player, score: player.score + 1 } : player
    ),
    updated_at: new Date().toISOString(),
  };
}

function withPhase(
  match: MatchRow,
  phase: MatchPhase,
  patch: Partial<MatchRow> = {}
): MatchRow {
  return {
    ...match,
    ...patch,
    phase,
    updated_at: new Date().toISOString(),
  };
}

export function applyQuestion(
  match: MatchRow,
  question: QuestionBankRow,
  index: number
): MatchRow {
  const priorUsed = match.prompt_payload.used_question_ids ?? [];
  const payload: MatchPromptPayload = {
    ...question.payload,
    question_id: question.id,
    used_question_ids: [...priorUsed, question.id],
  };
  if (match.mode === "career-paths") {
    payload.revealed = 0;
  }
  return withPhase(match, "open", {
    question_index: index,
    prompt_text: question.prompt_text,
    prompt_payload: payload,
    answer_key: question.answer_key,
    buzz_player_id: null,
    answering_player_id: null,
    phase_ends_at: null,
  });
}

export function claimBuzz(match: MatchRow, playerId: string): MatchRow {
  if (match.status !== "active") {
    throw new MatchEngineError("Match is not active.", 409);
  }
  if (match.phase !== "open") {
    throw new MatchEngineError("Buzzing is not open right now.", 409);
  }
  if (match.buzz_player_id) {
    throw new MatchEngineError("Someone already buzzed.", 409);
  }
  if (!match.players.some((player) => player.id === playerId)) {
    throw new MatchEngineError("You are not in this match.", 403);
  }

  return withPhase(match, "answering", {
    buzz_player_id: playerId,
    answering_player_id: playerId,
  });
}

export function revealNextCrest(match: MatchRow): MatchRow {
  if (match.mode !== "career-paths") {
    throw new MatchEngineError("Only Career Paths reveals crests.");
  }
  if (match.phase !== "open" && match.phase !== "steal") {
    throw new MatchEngineError("Cannot reveal a crest in this phase.", 409);
  }
  const crests = match.prompt_payload.crests ?? [];
  const revealed = match.prompt_payload.revealed ?? 0;
  if (revealed >= crests.length - 1 && match.phase === "open") {
    throw new MatchEngineError("All crests are already visible.", 409);
  }
  const nextRevealed =
    match.phase === "steal"
      ? crests.length - 1
      : Math.min(revealed + 1, crests.length - 1);
  return {
    ...match,
    prompt_payload: {
      ...match.prompt_payload,
      revealed: nextRevealed,
    },
    updated_at: new Date().toISOString(),
  };
}

export function submitAnswer(
  match: MatchRow,
  playerId: string,
  answer: string
): MatchRow {
  if (match.status !== "active") {
    throw new MatchEngineError("Match is not active.", 409);
  }
  if (match.phase !== "answering" && match.phase !== "steal") {
    throw new MatchEngineError("Not accepting answers right now.", 409);
  }
  if (match.answering_player_id !== playerId) {
    throw new MatchEngineError("It is not your turn to answer.", 403);
  }

  const correct = answersMatch(answer, match.answer_key);

  if (match.phase === "answering") {
    if (correct) {
      return withPhase(bumpScore(match, playerId), "between", {
        answering_player_id: null,
      });
    }
    if (match.mode === "buzzer" || match.mode === "career-paths") {
      const stealId = opponentPlayerId(match, playerId);
      if (!stealId) {
        return withPhase(match, "between", { answering_player_id: null });
      }
      const nextPayload =
        match.mode === "career-paths"
          ? {
              ...match.prompt_payload,
              revealed: (match.prompt_payload.crests?.length ?? 1) - 1,
            }
          : match.prompt_payload;
      return withPhase(match, "steal", {
        answering_player_id: stealId,
        prompt_payload: nextPayload,
      });
    }
    if (match.mode === "twenty-questions") {
      return withPhase(match, "between", { answering_player_id: null });
    }
    // Lies / WDYK demo grading: wrong awards opponent.
    const stealId = opponentPlayerId(match, playerId);
    const scored = stealId ? bumpScore(match, stealId) : match;
    return withPhase(scored, "between", { answering_player_id: null });
  }

  // Steal phase
  if (correct) {
    return withPhase(bumpScore(match, playerId), "between", {
      answering_player_id: null,
    });
  }
  return withPhase(match, "between", { answering_player_id: null });
}

export function advanceAfterBetween(
  match: MatchRow,
  nextQuestion: QuestionBankRow | null
): MatchRow {
  if (match.phase !== "between" && match.phase !== "prompt") {
    throw new MatchEngineError("Nothing to advance.", 409);
  }
  const nextIndex = match.question_index + 1;
  if (!nextQuestion || nextIndex >= match.question_total) {
    return withPhase(match, "finished", {
      status: "finished",
      buzz_player_id: null,
      answering_player_id: null,
      answer_key: "",
    });
  }
  return applyQuestion(match, nextQuestion, nextIndex);
}

/** Opens answering without a buzz (Lies / 20Q / WDYK only — not buzz modes). */
export function openAnswerFor(match: MatchRow, playerId: string): MatchRow {
  if (match.mode === "buzzer" || match.mode === "career-paths") {
    throw new MatchEngineError("Use buzz for this mode.", 409);
  }
  if (match.phase !== "open" && match.phase !== "prompt") {
    throw new MatchEngineError("Cannot open answers now.", 409);
  }
  if (!match.players.some((player) => player.id === playerId)) {
    throw new MatchEngineError("Player is not in this match.", 400);
  }
  return withPhase(match, "answering", {
    answering_player_id: playerId,
    buzz_player_id: playerId,
  });
}
