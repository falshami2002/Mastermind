import { splitPromptWords, visibleBuzzerPrompt } from "@/lib/match-engine";
import type { MatchPromptPayload, MatchPublic } from "@/lib/match-types";

export type MatchLiveStream = {
  match_id: string;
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
    visible_prompt: sanitized.prompt_text,
    visible_crests: sanitized.prompt_payload.crests ?? [],
    stream_complete: Boolean(sanitized.prompt_payload.stream_complete),
    revealed: sanitized.prompt_payload.revealed ?? 0,
    updated_at: new Date(nowMs).toISOString(),
  };
}

export function applyLiveStream(
  match: MatchPublic,
  stream: Pick<
    MatchLiveStream,
    "visible_prompt" | "visible_crests" | "stream_complete" | "revealed"
  >
): MatchPublic {
  if (match.mode === "buzzer") {
    return {
      ...match,
      prompt_text: stream.visible_prompt || match.prompt_text,
      prompt_payload: {
        ...match.prompt_payload,
        words: splitPromptWords(stream.visible_prompt || match.prompt_text),
        stream_complete: stream.stream_complete,
      },
    };
  }
  if (match.mode === "career-paths") {
    return {
      ...match,
      prompt_payload: {
        ...match.prompt_payload,
        crests: stream.visible_crests,
        revealed: stream.revealed,
        stream_complete: stream.stream_complete,
      },
    };
  }
  return match;
}
