import type { GameModeId } from "@/lib/game-modes";
import type {
  MatchPhase,
  MatchPromptPayload,
  MatchPublic,
  MatchRow,
  QuestionBankRow,
} from "@/lib/match-types";

export const BUZZER_MS_PER_WORD = 280;
/** Extra buzz window after the full Buzzer prompt has streamed. */
export const BUZZ_WINDOW_MS = 12_000;
export const CAREER_OPEN_MS = 20_000;
export const BUZZ_ANSWER_MS = 15_000;
export const BUZZ_STEAL_MS = 10_000;
export const LIES_PROVE_MS = 30_000;
export const LIES_OPEN_MS = 20_000;
export const WDYK_TURN_MS = 5000;
export const TWENTY_Q_TURN_MS = 15_000;
export const BETWEEN_MS = 8000;

const PROMPT_WORD_SPLIT = /\s+/u;
const LISTED_ANSWER_SPLIT = /[\n,;|/]+/u;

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

export function splitPromptWords(text: string): string[] {
  return text
    .trim()
    .split(PROMPT_WORD_SPLIT)
    .filter((word) => word.length > 0);
}

export function countListedAnswers(value: string): number {
  return value
    .split(LISTED_ANSWER_SPLIT)
    .map((part) => part.trim())
    .filter((part) => part.length > 0).length;
}

export function visibleBuzzerPrompt(
  match: Pick<MatchRow, "mode" | "phase" | "prompt_text" | "prompt_payload">,
  nowMs = Date.now()
): string {
  if (match.mode !== "buzzer" || match.phase !== "open") {
    return match.prompt_text;
  }
  const words =
    match.prompt_payload.words ?? splitPromptWords(match.prompt_text);
  if (words.length === 0) {
    return match.prompt_text;
  }
  const startedAt = match.prompt_payload.stream_started_at;
  if (!startedAt) {
    return match.prompt_text;
  }
  const startedMs = Date.parse(startedAt);
  if (Number.isNaN(startedMs)) {
    return match.prompt_text;
  }
  const elapsed = Math.max(0, nowMs - startedMs);
  const visible = Math.min(
    words.length,
    Math.max(1, Math.floor(elapsed / BUZZER_MS_PER_WORD) + 1)
  );
  return words.slice(0, visible).join(" ");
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

function playerBySeat(match: MatchRow, seat: number) {
  return match.players.find((player) => player.seat === seat) ?? null;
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

function toBetween(match: MatchRow, patch: Partial<MatchRow> = {}): MatchRow {
  return withPhase(match, "between", {
    answering_player_id: null,
    buzz_player_id: null,
    ...patch,
    phase_ends_at: endsAt(BETWEEN_MS),
  });
}

function endsAt(msFromNow: number): string {
  return new Date(Date.now() + msFromNow).toISOString();
}

function assertClockOpen(match: MatchRow, message: string): void {
  if (match.phase_ends_at && Date.parse(match.phase_ends_at) <= Date.now()) {
    throw new MatchEngineError(message, 409);
  }
}

function buzzOpenMs(promptText: string, payload: MatchPromptPayload): number {
  const words = payload.words ?? splitPromptWords(promptText);
  const streamMs = Math.max(1, words.length) * BUZZER_MS_PER_WORD;
  return streamMs + BUZZ_WINDOW_MS;
}

function defaultLives(match: MatchRow): Record<string, number> {
  const lives: Record<string, number> = {};
  for (const player of match.players) {
    lives[player.id] = 3;
  }
  return lives;
}

function defaultPasses(match: MatchRow): Record<string, number> {
  const passes: Record<string, number> = {};
  for (const player of match.players) {
    passes[player.id] = 1;
  }
  return passes;
}

function batteryPlayerId(match: MatchRow, index: number): string | null {
  const midpoint = Math.ceil(match.question_total / 2);
  const seat = index < midpoint ? 0 : 1;
  return playerBySeat(match, seat)?.id ?? match.players[0]?.id ?? null;
}

function finishCategoryIfNeeded(
  match: MatchRow,
  lives: Record<string, number>
): MatchRow | null {
  const alive = match.players.filter((player) => (lives[player.id] ?? 0) > 0);
  if (alive.length === 1) {
    const [winner] = alive;
    if (!winner) {
      return null;
    }
    return toBetween(bumpScore(match, winner.id), {
      prompt_payload: {
        ...match.prompt_payload,
        lives,
      },
    });
  }
  if (alive.length === 0) {
    return toBetween(match, {
      prompt_payload: {
        ...match.prompt_payload,
        lives,
      },
    });
  }
  return null;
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

  if (match.mode === "buzzer") {
    payload.words = splitPromptWords(question.prompt_text);
    payload.stream_started_at = new Date().toISOString();
  }

  if (match.mode === "career-paths") {
    return withPhase(match, "open", {
      question_index: index,
      prompt_text: question.prompt_text,
      prompt_payload: payload,
      answer_key: question.answer_key,
      buzz_player_id: null,
      answering_player_id: null,
      phase_ends_at: endsAt(CAREER_OPEN_MS),
    });
  }

  if (match.mode === "buzzer") {
    return withPhase(match, "open", {
      question_index: index,
      prompt_text: question.prompt_text,
      prompt_payload: payload,
      answer_key: question.answer_key,
      buzz_player_id: null,
      answering_player_id: null,
      phase_ends_at: endsAt(buzzOpenMs(question.prompt_text, payload)),
    });
  }

  if (match.mode === "lies") {
    payload.bid = 0;
    payload.bidder_id = undefined;
    return withPhase(match, "open", {
      question_index: index,
      prompt_text: question.prompt_text,
      prompt_payload: payload,
      answer_key: question.answer_key,
      buzz_player_id: null,
      answering_player_id: null,
      phase_ends_at: endsAt(LIES_OPEN_MS),
    });
  }

  if (match.mode === "what-do-you-know") {
    payload.lives = defaultLives(match);
    payload.passes = defaultPasses(match);
    payload.used_answers = [];
    const first = playerBySeat(match, 0);
    return withPhase(match, "answering", {
      question_index: index,
      prompt_text: question.prompt_text,
      prompt_payload: payload,
      answer_key: question.answer_key,
      buzz_player_id: first?.id ?? null,
      answering_player_id: first?.id ?? null,
      phase_ends_at: endsAt(WDYK_TURN_MS),
    });
  }

  if (match.mode === "twenty-questions") {
    const batter = batteryPlayerId(match, index);
    return withPhase(match, "answering", {
      question_index: index,
      prompt_text: question.prompt_text,
      prompt_payload: {
        ...payload,
        battery_player_id: batter ?? undefined,
      },
      answer_key: question.answer_key,
      buzz_player_id: batter,
      answering_player_id: batter,
      phase_ends_at: endsAt(TWENTY_Q_TURN_MS),
    });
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
  if (match.phase_ends_at && Date.parse(match.phase_ends_at) <= Date.now()) {
    throw new MatchEngineError("Buzz window expired.", 409);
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
    phase_ends_at: endsAt(BUZZ_ANSWER_MS),
  });
}

export function revealNextCrest(match: MatchRow): MatchRow {
  if (match.mode !== "career-paths") {
    throw new MatchEngineError("Only Career Paths reveals crests.");
  }
  if (match.phase !== "open" && match.phase !== "steal") {
    throw new MatchEngineError("Cannot reveal a crest in this phase.", 409);
  }
  if (match.phase_ends_at && Date.parse(match.phase_ends_at) <= Date.now()) {
    throw new MatchEngineError("Timer expired. Refresh and try again.", 409);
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
    // Active reveals keep the buzz window alive; idle open still times out.
    phase_ends_at:
      match.phase === "open" ? endsAt(CAREER_OPEN_MS) : match.phase_ends_at,
    updated_at: new Date().toISOString(),
  };
}

export function raiseBid(match: MatchRow, playerId: string): MatchRow {
  if (match.mode !== "lies") {
    throw new MatchEngineError("Bidding is only for Lies.");
  }
  if (match.status !== "active" || match.phase !== "open") {
    throw new MatchEngineError("Bidding is not open right now.", 409);
  }
  if (!match.players.some((player) => player.id === playerId)) {
    throw new MatchEngineError("You are not in this match.", 403);
  }
  assertClockOpen(match, "Bidding window expired.");
  const current = match.prompt_payload.bid ?? 0;
  return {
    ...match,
    prompt_payload: {
      ...match.prompt_payload,
      bid: current + 1,
      bidder_id: playerId,
    },
    phase_ends_at: endsAt(LIES_OPEN_MS),
    updated_at: new Date().toISOString(),
  };
}

/** Opponent forces the current bidder to prove the bid in 30s. */
export function challengeBid(match: MatchRow, challengerId: string): MatchRow {
  if (match.mode !== "lies") {
    throw new MatchEngineError("Challenges are only for Lies.");
  }
  if (match.status !== "active" || match.phase !== "open") {
    throw new MatchEngineError("Nothing to challenge right now.", 409);
  }
  const bid = match.prompt_payload.bid ?? 0;
  const bidderId = match.prompt_payload.bidder_id;
  if (bid < 1 || !bidderId) {
    throw new MatchEngineError("Need a bid on the table first.", 409);
  }
  if (challengerId === bidderId) {
    throw new MatchEngineError("Opponent must challenge the bid.", 409);
  }
  if (!match.players.some((player) => player.id === challengerId)) {
    throw new MatchEngineError("You are not in this match.", 403);
  }
  assertClockOpen(match, "Bidding window expired.");
  return withPhase(match, "answering", {
    answering_player_id: bidderId,
    buzz_player_id: bidderId,
    phase_ends_at: endsAt(LIES_PROVE_MS),
  });
}

/** Bidder locks in and starts the 30s prove clock themselves. */
export function startProve(match: MatchRow, playerId: string): MatchRow {
  if (match.mode !== "lies") {
    throw new MatchEngineError("Prove is only for Lies.");
  }
  if (match.status !== "active" || match.phase !== "open") {
    throw new MatchEngineError("Cannot prove right now.", 409);
  }
  const bid = match.prompt_payload.bid ?? 0;
  const bidderId = match.prompt_payload.bidder_id;
  if (bid < 1 || bidderId !== playerId) {
    throw new MatchEngineError("Only the current bidder can prove.", 409);
  }
  assertClockOpen(match, "Bidding window expired.");
  return withPhase(match, "answering", {
    answering_player_id: playerId,
    buzz_player_id: playerId,
    phase_ends_at: endsAt(LIES_PROVE_MS),
  });
}

function loseWdykLife(match: MatchRow, playerId: string): MatchRow {
  const lives = {
    ...(match.prompt_payload.lives ?? defaultLives(match)),
  };
  lives[playerId] = Math.max(0, (lives[playerId] ?? 0) - 1);
  const finished = finishCategoryIfNeeded(match, lives);
  if (finished) {
    return finished;
  }
  const nextId = opponentPlayerId(match, playerId);
  return withPhase(match, "answering", {
    answering_player_id: nextId,
    buzz_player_id: nextId,
    phase_ends_at: endsAt(WDYK_TURN_MS),
    prompt_payload: {
      ...match.prompt_payload,
      lives,
    },
  });
}

export function usePass(match: MatchRow, playerId: string): MatchRow {
  if (match.mode !== "what-do-you-know") {
    throw new MatchEngineError("Pass is only for What Do You Know.");
  }
  if (match.status !== "active" || match.phase !== "answering") {
    throw new MatchEngineError("Cannot pass right now.", 409);
  }
  if (match.answering_player_id !== playerId) {
    throw new MatchEngineError("It is not your turn.", 403);
  }
  assertClockOpen(match, "Turn expired.");
  const passes = {
    ...(match.prompt_payload.passes ?? defaultPasses(match)),
  };
  if ((passes[playerId] ?? 0) < 1) {
    throw new MatchEngineError("No passes left.", 409);
  }
  passes[playerId] = (passes[playerId] ?? 0) - 1;
  const nextId = opponentPlayerId(match, playerId);
  return withPhase(match, "answering", {
    answering_player_id: nextId,
    buzz_player_id: nextId,
    phase_ends_at: endsAt(WDYK_TURN_MS),
    prompt_payload: {
      ...match.prompt_payload,
      passes,
    },
  });
}

export function resolvePhaseTimeout(match: MatchRow): MatchRow {
  if (match.status !== "active") {
    throw new MatchEngineError("Match is not active.", 409);
  }
  if (!match.phase_ends_at) {
    throw new MatchEngineError("No timed phase to resolve.", 409);
  }
  if (Date.parse(match.phase_ends_at) > Date.now()) {
    throw new MatchEngineError("Timer is still running.", 409);
  }

  if (match.mode === "lies" && match.phase === "answering") {
    const bidderId = match.answering_player_id;
    const stealId = bidderId ? opponentPlayerId(match, bidderId) : null;
    const scored = stealId ? bumpScore(match, stealId) : match;
    return toBetween(scored);
  }

  if (match.mode === "lies" && match.phase === "open") {
    const bid = match.prompt_payload.bid ?? 0;
    const bidderId = match.prompt_payload.bidder_id;
    // Unchallenged bid stands; an empty table just moves on.
    if (bid > 0 && bidderId) {
      return toBetween(bumpScore(match, bidderId));
    }
    return toBetween(match);
  }

  if (match.mode === "what-do-you-know" && match.phase === "answering") {
    const current = match.answering_player_id;
    if (!current) {
      return toBetween(match);
    }
    return loseWdykLife(match, current);
  }

  if (match.mode === "twenty-questions" && match.phase === "answering") {
    return toBetween(match);
  }

  if (
    (match.mode === "buzzer" || match.mode === "career-paths") &&
    match.phase === "open"
  ) {
    return toBetween(match);
  }

  if (
    (match.mode === "buzzer" || match.mode === "career-paths") &&
    (match.phase === "answering" || match.phase === "steal")
  ) {
    const current = match.answering_player_id;
    if (!current) {
      return toBetween(match);
    }
    // Missed answer / steal clock — same outcome as a wrong lock-in.
    return applySubmittedAnswer(match, current, "");
  }

  throw new MatchEngineError("This phase does not time out.", 409);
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
  assertClockOpen(match, "Answer window expired.");
  return applySubmittedAnswer(match, playerId, answer);
}

function applySubmittedAnswer(
  match: MatchRow,
  playerId: string,
  answer: string
): MatchRow {
  if (match.mode === "lies" && match.phase === "answering") {
    const bid = match.prompt_payload.bid ?? 0;
    const listed = countListedAnswers(answer);
    if (listed >= bid && bid > 0) {
      return toBetween(bumpScore(match, playerId));
    }
    const stealId = opponentPlayerId(match, playerId);
    const scored = stealId ? bumpScore(match, stealId) : match;
    return toBetween(scored);
  }

  if (match.mode === "what-do-you-know" && match.phase === "answering") {
    const normalized = normalizeAnswer(answer);
    if (!normalized) {
      return loseWdykLife(match, playerId);
    }
    const used = match.prompt_payload.used_answers ?? [];
    if (used.includes(normalized)) {
      return loseWdykLife(match, playerId);
    }
    const nextId = opponentPlayerId(match, playerId);
    return withPhase(match, "answering", {
      answering_player_id: nextId,
      buzz_player_id: nextId,
      phase_ends_at: endsAt(WDYK_TURN_MS),
      prompt_payload: {
        ...match.prompt_payload,
        used_answers: [...used, normalized],
      },
    });
  }

  const correct = answersMatch(answer, match.answer_key);

  if (match.phase === "answering") {
    if (correct) {
      return toBetween(bumpScore(match, playerId));
    }
    if (match.mode === "buzzer" || match.mode === "career-paths") {
      const stealId = opponentPlayerId(match, playerId);
      if (!stealId) {
        return toBetween(match);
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
        phase_ends_at: endsAt(BUZZ_STEAL_MS),
      });
    }
    if (match.mode === "twenty-questions") {
      return toBetween(match);
    }
    const stealId = opponentPlayerId(match, playerId);
    const scored = stealId ? bumpScore(match, stealId) : match;
    return toBetween(scored);
  }

  // Steal phase
  if (correct) {
    return toBetween(bumpScore(match, playerId));
  }
  return toBetween(match);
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
      phase_ends_at: null,
      answer_key: "",
    });
  }
  return applyQuestion(match, nextQuestion, nextIndex);
}

/** Opens answering without a buzz (legacy / manual — prefer mode auto-turns). */
export function openAnswerFor(match: MatchRow, playerId: string): MatchRow {
  if (match.mode === "buzzer" || match.mode === "career-paths") {
    throw new MatchEngineError("Use buzz for this mode.", 409);
  }
  if (match.mode === "what-do-you-know" || match.mode === "twenty-questions") {
    throw new MatchEngineError("Turns open automatically in this mode.", 409);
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
