import { splitPromptWords, visibleBuzzerPrompt } from "@/lib/match-engine";
import type { MatchPromptPayload, MatchPublic } from "@/lib/match-types";

export type MatchLiveStream = {
  match_id: string;
  question_index: number;
  phase: string;
  match_version: number;
  visible_prompt: string;
  visible_crests: string[];
  stream_complete: boolean;
  revealed: number;
  updated_at: string;
};

function careerVisibleCount(match: MatchPublic): number {
  const crests = match.prompt_payload.crests ?? [];
  if (crests.length === 0) {
    return 0;
  }
  if (
    match.status === "finished" ||
    match.phase === "steal" ||
    match.phase === "between" ||
    match.phase === "finished"
  ) {
    return crests.length;
  }
  const revealed = match.prompt_payload.revealed ?? 0;
  return Math.min(crests.length, Math.max(0, revealed) + 1);
}

function buzzerStreamComplete(match: MatchPublic, nowMs: number): boolean {
  if (match.mode !== "buzzer" || match.phase !== "open") {
    return true;
  }
  const words =
    match.prompt_payload.words ?? splitPromptWords(match.prompt_text);
  if (words.length === 0) {
    return true;
  }
  return visibleBuzzerPrompt(match, nowMs) === words.join(" ");
}

/** Strip future Buzzer words and Career clubs from a client-facing snapshot. */
export function sanitizePublicMatch(
  match: MatchPublic,
  nowMs = Date.now()
): MatchPublic {
  const payload: MatchPromptPayload = { ...match.prompt_payload };

  if (match.mode === "buzzer") {
    const complete = buzzerStreamComplete(match, nowMs);
    const visible = complete
      ? match.prompt_text
      : visibleBuzzerPrompt(match, nowMs);
    payload.words = splitPromptWords(visible);
    payload.stream_complete = complete;
    return {
      ...match,
      prompt_text: visible,
      prompt_payload: payload,
    };
  }

  if (match.mode === "career-paths") {
    const visibleCrests = (payload.crests ?? []).slice(
      0,
      careerVisibleCount(match)
    );
    payload.crests = visibleCrests;
    payload.stream_complete =
      visibleCrests.length >= (match.prompt_payload.crests ?? []).length;
    return {
      ...match,
      prompt_payload: payload,
    };
  }

  return match;
}

export function liveStreamFromMatch(
  match: MatchPublic,
  nowMs = Date.now()
): MatchLiveStream {
  const sanitized = sanitizePublicMatch(match, nowMs);
  return {
    match_id: match.id,
    question_index: match.question_index,
    phase: match.phase,
    match_version: match.version,
    visible_prompt: sanitized.prompt_text,
    visible_crests: sanitized.prompt_payload.crests ?? [],
    stream_complete: Boolean(sanitized.prompt_payload.stream_complete),
    revealed: sanitized.prompt_payload.revealed ?? 0,
    updated_at: new Date(nowMs).toISOString(),
  };
}

function streamBelongsToMatch(
  match: MatchPublic,
  stream: Pick<MatchLiveStream, "question_index" | "match_version">
): boolean {
  if (
    typeof stream.question_index === "number" &&
    stream.question_index !== match.question_index
  ) {
    return false;
  }
  if (
    typeof stream.match_version === "number" &&
    stream.match_version < match.version
  ) {
    return false;
  }
  return true;
}

function buzzerPromptAdvances(current: string, next: string): boolean {
  if (!next) {
    return false;
  }
  if (!current) {
    return true;
  }
  return (
    next === current ||
    next.startsWith(`${current} `) ||
    next.startsWith(current)
  );
}

export function applyLiveStream(
  match: MatchPublic,
  stream: Pick<
    MatchLiveStream,
    | "question_index"
    | "match_version"
    | "visible_prompt"
    | "visible_crests"
    | "stream_complete"
    | "revealed"
  >
): MatchPublic {
  if (!streamBelongsToMatch(match, stream)) {
    return match;
  }
  if (match.mode === "buzzer") {
    const nextPrompt = stream.visible_prompt || match.prompt_text;
    if (!buzzerPromptAdvances(match.prompt_text, nextPrompt)) {
      return match;
    }
    return {
      ...match,
      prompt_text: nextPrompt,
      prompt_payload: {
        ...match.prompt_payload,
        words: splitPromptWords(nextPrompt),
        stream_complete: stream.stream_complete,
      },
    };
  }
  if (match.mode === "career-paths") {
    const currentCrests = match.prompt_payload.crests ?? [];
    const nextCrests = stream.visible_crests;
    if (nextCrests.length < currentCrests.length) {
      return match;
    }
    return {
      ...match,
      prompt_payload: {
        ...match.prompt_payload,
        crests: nextCrests,
        revealed: Math.max(stream.revealed, match.prompt_payload.revealed ?? 0),
        stream_complete:
          stream.stream_complete || match.prompt_payload.stream_complete,
      },
    };
  }
  return match;
}

/** Keep a same-version snapshot from rewinding a newer visible prefix. */
export function mergeMatchSnapshot(
  current: MatchPublic,
  next: MatchPublic
): MatchPublic {
  if (next.version < current.version) {
    return current;
  }
  if (
    next.version !== current.version ||
    next.question_index !== current.question_index ||
    next.phase !== current.phase
  ) {
    return next;
  }
  if (
    current.mode === "buzzer" &&
    current.prompt_text.length > next.prompt_text.length &&
    current.prompt_text.startsWith(next.prompt_text)
  ) {
    return {
      ...next,
      prompt_text: current.prompt_text,
      prompt_payload: {
        ...next.prompt_payload,
        words: current.prompt_payload.words,
        stream_complete: current.prompt_payload.stream_complete,
      },
    };
  }
  if (current.mode === "career-paths") {
    const currentCrests = current.prompt_payload.crests ?? [];
    const nextCrests = next.prompt_payload.crests ?? [];
    if (currentCrests.length > nextCrests.length) {
      return {
        ...next,
        prompt_payload: {
          ...next.prompt_payload,
          crests: currentCrests,
          revealed: current.prompt_payload.revealed,
          stream_complete: current.prompt_payload.stream_complete,
        },
      };
    }
  }
  return next;
}
