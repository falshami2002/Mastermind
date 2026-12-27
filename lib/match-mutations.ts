import { startBuzzerStreamJob } from "@/lib/buzzer-stream";
import type { GameModeId } from "@/lib/game-modes";
import { isGameModeId } from "@/lib/game-modes";
import {
  advanceAfterBetween,
  challengeBid as engineChallengeBid,
  raiseBid as engineRaiseBid,
  resolvePhaseTimeout as engineResolveTimeout,
  revealNextCrest as engineRevealCrest,
  startProve as engineStartProve,
  submitAnswer as engineSubmitAnswer,
  usePass as engineUsePass,
  MatchEngineError,
  openAnswerFor,
  questionTotalForMode,
  toPublicMatch,
} from "@/lib/match-engine";
import { sanitizePublicMatch } from "@/lib/match-public";
import type {
  MatchPlayer,
  MatchPublic,
  MatchRow,
  QuestionBankRow,
} from "@/lib/match-types";
import { mapRpcError, mapRpcResultPayload } from "@/lib/supabase/rpc";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export class MatchMutationError extends Error {
  status: number;
  match?: MatchPublic;

  constructor(
    message: string,
    status: number,
    match?: MatchPublic,
    cause?: unknown
  ) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "MatchMutationError";
    this.status = status;
    this.match = match;
  }
}

const STREAM_TABLE_MISSING_RE =
  /match_live_stream|publish_match_live_stream|schema cache|does not exist|could not find/iu;

function admin() {
  return createServerSupabaseClient();
}

function throwMapped(error: { message?: string; code?: string }): never {
  const mapped = mapRpcError(error);
  throw new MatchMutationError(mapped.message, mapped.status);
}

function asPublic(data: unknown): MatchPublic {
  return sanitizePublicMatch(data as MatchPublic);
}

async function publishLiveStream(match: MatchPublic): Promise<void> {
  // `match` must already be sanitized so this row never carries future words/clubs.
  const { error } = await admin().rpc("publish_match_live_stream", {
    p_match_id: match.id,
    p_question_index: match.question_index,
    p_phase: match.phase,
    p_match_version: match.version,
    p_visible_prompt: match.prompt_text,
    p_visible_crests: match.prompt_payload.crests ?? [],
    p_stream_complete: Boolean(match.prompt_payload.stream_complete),
    p_revealed: match.prompt_payload.revealed ?? 0,
  });
  // Table arrives with match-schema.sql; GET sanitization still holds meanwhile.
  if (error && !STREAM_TABLE_MISSING_RE.test(error.message)) {
    throwMapped(error);
  }
}

async function loadInternal(matchId: string): Promise<MatchRow> {
  const { data, error } = await admin().rpc("load_match_internal", {
    p_match_id: matchId,
  });
  if (error) {
    throwMapped(error);
  }
  const payload = data as {
    match: Omit<MatchRow, "players"> & { answer_key: string };
    players: MatchPlayer[];
  };
  return {
    ...payload.match,
    players: payload.players,
    prompt_payload: (payload.match.prompt_payload ??
      {}) as MatchRow["prompt_payload"],
  };
}

async function saveState(
  userId: string,
  match: MatchRow,
  expectedVersion: number
): Promise<MatchPublic> {
  const { data, error } = await admin().rpc("save_match_state", {
    p_user_id: userId,
    p_match_id: match.id,
    p_expected_version: expectedVersion,
    p_state: {
      status: match.status,
      phase: match.phase,
      question_index: match.question_index,
      question_total: match.question_total,
      prompt_text: match.prompt_text,
      prompt_payload: match.prompt_payload,
      answer_key: match.answer_key,
      buzz_player_id: match.buzz_player_id,
      answering_player_id: match.answering_player_id,
      phase_ends_at: match.phase_ends_at,
      players: match.players.map((player) => ({
        id: player.id,
        score: player.score,
      })),
    },
  });

  if (error) {
    throwMapped(error);
  }

  const mapped = mapRpcResultPayload(data);
  if (!mapped.ok) {
    const conflictMatch =
      data && typeof data === "object" && "match" in data
        ? ((data as { match?: MatchPublic }).match ?? undefined)
        : undefined;
    throw new MatchMutationError(
      mapped.message,
      mapped.status,
      conflictMatch ? asPublic(conflictMatch) : undefined
    );
  }

  const saved = asPublic(data);
  await publishLiveStream(saved);
  await startBuzzerStreamJob(saved);
  return saved;
}

async function pickNextQuestion(
  mode: GameModeId,
  excludeIds: string[] = []
): Promise<QuestionBankRow | null> {
  const { data, error } = await admin().rpc("pick_questions", {
    p_mode: mode,
    p_limit: 24,
  });
  if (error) {
    throwMapped(error);
  }
  const rows = (data ?? []) as QuestionBankRow[];
  if (rows.length === 0) {
    return null;
  }
  const blocked = new Set(excludeIds);
  // Prefer unused ids; if the bank is smaller than the match length, reuse.
  return rows.find((row) => !blocked.has(row.id)) ?? rows[0] ?? null;
}

export async function startMatchForUser(input: {
  userId: string;
  lobbyId: string;
  /** Optional; when set must match the next queued vote. Queue drives the mode. */
  mode?: string;
}): Promise<MatchPublic> {
  if (input.mode?.trim() && !isGameModeId(input.mode)) {
    throw new MatchMutationError("Unknown game mode.", 400);
  }
  const { data, error } = await admin().rpc("start_match", {
    p_user_id: input.userId,
    p_lobby_id: input.lobbyId,
    p_mode: input.mode?.trim() || "",
  });
  if (error) {
    throwMapped(error);
  }
  const match = asPublic(data);
  await publishLiveStream(match);
  await startBuzzerStreamJob(match);
  return match;
}

export async function getMatchForUser(
  userId: string,
  matchId: string
): Promise<MatchPublic> {
  const { data, error } = await admin().rpc("get_match", {
    p_user_id: userId,
    p_match_id: matchId,
  });
  if (error) {
    throwMapped(error);
  }
  const match = asPublic(data);
  await publishLiveStream(match);
  return match;
}

export async function getActiveMatchForLobby(
  userId: string,
  lobbyId: string
): Promise<MatchPublic | null> {
  const { data, error } = await admin().rpc("get_active_match_for_lobby", {
    p_user_id: userId,
    p_lobby_id: lobbyId,
  });
  if (error) {
    throwMapped(error);
  }
  if (!data) {
    return null;
  }
  const match = asPublic(data);
  await publishLiveStream(match);
  return match;
}

export async function buzzForUser(input: {
  userId: string;
  matchId: string;
  expectedVersion: number;
}): Promise<MatchPublic> {
  const { data, error } = await admin().rpc("claim_buzz", {
    p_user_id: input.userId,
    p_match_id: input.matchId,
    p_expected_version: input.expectedVersion,
  });
  if (error) {
    throwMapped(error);
  }
  const mapped = mapRpcResultPayload(data);
  if (!mapped.ok) {
    const conflictMatch =
      data && typeof data === "object" && "match" in data
        ? ((data as { match?: MatchPublic }).match ?? undefined)
        : undefined;
    throw new MatchMutationError(
      mapped.message,
      mapped.status,
      conflictMatch ? asPublic(conflictMatch) : undefined
    );
  }
  const match = asPublic(data);
  await publishLiveStream(match);
  return match;
}

function rethrowEngine(error: unknown): never {
  if (error instanceof MatchEngineError) {
    throw new MatchMutationError(error.message, error.status, undefined, error);
  }
  throw error;
}

export async function revealCrestForUser(input: {
  userId: string;
  matchId: string;
}): Promise<MatchPublic> {
  const internal = await loadInternal(input.matchId);
  if (!internal.players.some((player) => player.user_id === input.userId)) {
    throw new MatchMutationError("You are not in this match.", 403);
  }
  const { version } = internal;
  try {
    const next = engineRevealCrest(internal);
    return await saveState(input.userId, next, version);
  } catch (error) {
    rethrowEngine(error);
  }
}

export async function submitAnswerForUser(input: {
  userId: string;
  matchId: string;
  answer: string;
}): Promise<MatchPublic> {
  const internal = await loadInternal(input.matchId);
  const me = internal.players.find((player) => player.user_id === input.userId);
  if (!me) {
    throw new MatchMutationError("You are not in this match.", 403);
  }
  const { version } = internal;
  try {
    const next = engineSubmitAnswer(internal, me.id, input.answer);
    return await saveState(input.userId, next, version);
  } catch (error) {
    rethrowEngine(error);
  }
}

export async function advanceMatchForUser(input: {
  userId: string;
  matchId: string;
}): Promise<MatchPublic> {
  const internal = await loadInternal(input.matchId);
  if (!internal.players.some((player) => player.user_id === input.userId)) {
    throw new MatchMutationError("You are not in this match.", 403);
  }
  const { version } = internal;
  try {
    const nextQuestion = await pickNextQuestion(
      internal.mode,
      internal.prompt_payload.used_question_ids ?? []
    );
    // Ensure totals stay consistent with mode defaults if DB row is odd.
    if (internal.question_total < 1) {
      internal.question_total = questionTotalForMode(internal.mode);
    }
    const next = advanceAfterBetween(internal, nextQuestion);
    return await saveState(input.userId, next, version);
  } catch (error) {
    rethrowEngine(error);
  }
}

export async function openAnswerTurnForUser(input: {
  userId: string;
  matchId: string;
  targetPlayerId?: string;
}): Promise<MatchPublic> {
  const internal = await loadInternal(input.matchId);
  const me = internal.players.find((player) => player.user_id === input.userId);
  if (!me) {
    throw new MatchMutationError("You are not in this match.", 403);
  }
  const targetId = input.targetPlayerId ?? me.id;
  const { version } = internal;
  try {
    const next = openAnswerFor(internal, targetId);
    return await saveState(input.userId, next, version);
  } catch (error) {
    rethrowEngine(error);
  }
}

export async function raiseBidForUser(input: {
  userId: string;
  matchId: string;
}): Promise<MatchPublic> {
  const internal = await loadInternal(input.matchId);
  const me = internal.players.find((player) => player.user_id === input.userId);
  if (!me) {
    throw new MatchMutationError("You are not in this match.", 403);
  }
  const { version } = internal;
  try {
    const next = engineRaiseBid(internal, me.id);
    return await saveState(input.userId, next, version);
  } catch (error) {
    rethrowEngine(error);
  }
}

export async function challengeBidForUser(input: {
  userId: string;
  matchId: string;
}): Promise<MatchPublic> {
  const internal = await loadInternal(input.matchId);
  const me = internal.players.find((player) => player.user_id === input.userId);
  if (!me) {
    throw new MatchMutationError("You are not in this match.", 403);
  }
  const { version } = internal;
  try {
    const next = engineChallengeBid(internal, me.id);
    return await saveState(input.userId, next, version);
  } catch (error) {
    rethrowEngine(error);
  }
}

export async function startProveForUser(input: {
  userId: string;
  matchId: string;
}): Promise<MatchPublic> {
  const internal = await loadInternal(input.matchId);
  const me = internal.players.find((player) => player.user_id === input.userId);
  if (!me) {
    throw new MatchMutationError("You are not in this match.", 403);
  }
  const { version } = internal;
  try {
    const next = engineStartProve(internal, me.id);
    return await saveState(input.userId, next, version);
  } catch (error) {
    rethrowEngine(error);
  }
}

export async function usePassForUser(input: {
  userId: string;
  matchId: string;
}): Promise<MatchPublic> {
  const internal = await loadInternal(input.matchId);
  const me = internal.players.find((player) => player.user_id === input.userId);
  if (!me) {
    throw new MatchMutationError("You are not in this match.", 403);
  }
  const { version } = internal;
  try {
    const next = engineUsePass(internal, me.id);
    return await saveState(input.userId, next, version);
  } catch (error) {
    rethrowEngine(error);
  }
}

export async function resolveTimeoutForUser(input: {
  userId: string;
  matchId: string;
}): Promise<MatchPublic> {
  const internal = await loadInternal(input.matchId);
  if (!internal.players.some((player) => player.user_id === input.userId)) {
    throw new MatchMutationError("You are not in this match.", 403);
  }
  const { version } = internal;
  try {
    if (internal.phase === "between") {
      if (
        !internal.phase_ends_at ||
        Date.parse(internal.phase_ends_at) > Date.now()
      ) {
        throw new MatchEngineError("Timer is still running.", 409);
      }
      const nextQuestion = await pickNextQuestion(
        internal.mode,
        internal.prompt_payload.used_question_ids ?? []
      );
      if (internal.question_total < 1) {
        internal.question_total = questionTotalForMode(internal.mode);
      }
      const next = advanceAfterBetween(internal, nextQuestion);
      return await saveState(input.userId, next, version);
    }
    const next = engineResolveTimeout(internal);
    return await saveState(input.userId, next, version);
  } catch (error) {
    rethrowEngine(error);
  }
}

/** Advance the public Buzzer/Career stream from the server clock and full row. */
export async function tickMatchStreamForUser(input: {
  userId: string;
  matchId: string;
}): Promise<MatchPublic> {
  const internal = await loadInternal(input.matchId);
  if (!internal.players.some((player) => player.user_id === input.userId)) {
    throw new MatchMutationError("You are not in this match.", 403);
  }
  const match = sanitizePublicMatch(toPublicMatch(internal, input.userId));
  await publishLiveStream(match);
  return match;
}
