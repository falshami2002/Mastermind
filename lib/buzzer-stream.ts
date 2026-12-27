import {
  BUZZER_MS_PER_WORD,
  splitPromptWords,
  toPublicMatch,
} from "@/lib/match-engine";
import { sanitizePublicMatch } from "@/lib/match-public";
import type { MatchPlayer, MatchPublic, MatchRow } from "@/lib/match-types";
import { currentRequestOrigin } from "@/lib/request-origin";
import { createServiceSupabaseClient } from "@/lib/supabase/admin";

const STREAM_TABLE_MISSING_RE =
  /match_live_stream|publish_match_live_stream|schema cache|does not exist|could not find/iu;
const TRAILING_SLASH_RE = /\/$/u;

/** Stop a stuck job before Netlify's 15 minute background limit. */
const MAX_STREAM_MS = 120_000;

export type BuzzerStreamJob = {
  matchId: string;
  questionIndex: number;
  streamStartedAt: string;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** Milliseconds until the next Buzzer word should appear, or null when done. */
export function msUntilNextBuzzerWord(
  startedAt: string | undefined,
  wordCount: number,
  nowMs = Date.now()
): number | null {
  if (!startedAt || wordCount <= 0) {
    return null;
  }
  const startedMs = Date.parse(startedAt);
  if (Number.isNaN(startedMs)) {
    return null;
  }
  const elapsed = Math.max(0, nowMs - startedMs);
  const visible = Math.min(
    wordCount,
    Math.max(1, Math.floor(elapsed / BUZZER_MS_PER_WORD) + 1)
  );
  if (visible >= wordCount) {
    return null;
  }
  return Math.max(0, startedMs + visible * BUZZER_MS_PER_WORD - nowMs);
}

function wordCountFor(match: MatchRow): number {
  const words =
    match.prompt_payload.words ?? splitPromptWords(match.prompt_text);
  return words.length;
}

async function loadInternal(matchId: string): Promise<MatchRow | null> {
  const { data, error } = await createServiceSupabaseClient().rpc(
    "load_match_internal",
    { p_match_id: matchId }
  );
  if (error || !data) {
    return null;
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

async function publishVisibleStream(match: MatchPublic): Promise<void> {
  const { error } = await createServiceSupabaseClient().rpc(
    "publish_match_live_stream",
    {
      p_match_id: match.id,
      p_question_index: match.question_index,
      p_phase: match.phase,
      p_match_version: match.version,
      p_visible_prompt: match.prompt_text,
      p_visible_crests: match.prompt_payload.crests ?? [],
      p_stream_complete: Boolean(match.prompt_payload.stream_complete),
      p_revealed: match.prompt_payload.revealed ?? 0,
    }
  );
  if (error && !STREAM_TABLE_MISSING_RE.test(error.message)) {
    throw new Error(error.message);
  }
}

function jobStillCurrent(match: MatchRow, job: BuzzerStreamJob): boolean {
  return (
    match.id === job.matchId &&
    match.mode === "buzzer" &&
    match.status === "active" &&
    match.phase === "open" &&
    match.question_index === job.questionIndex &&
    match.prompt_payload.stream_started_at === job.streamStartedAt
  );
}

async function publishNextBuzzerPrefix(
  job: BuzzerStreamJob,
  deadline: number
): Promise<void> {
  if (Date.now() >= deadline) {
    return;
  }
  const internal = await loadInternal(job.matchId);
  if (!(internal && jobStillCurrent(internal, job))) {
    return;
  }
  const visible = sanitizePublicMatch(toPublicMatch(internal));
  await publishVisibleStream(visible);
  if (visible.prompt_payload.stream_complete) {
    return;
  }
  const waitMs = msUntilNextBuzzerWord(
    job.streamStartedAt,
    wordCountFor(internal)
  );
  if (waitMs === null) {
    return;
  }
  await sleep(Math.max(20, waitMs));
  await publishNextBuzzerPrefix(job, deadline);
}

/** Publish each newly visible Buzzer prefix until the prompt is fully shown. */
export function runBuzzerStreamLoop(job: BuzzerStreamJob): Promise<void> {
  return publishNextBuzzerPrefix(job, Date.now() + MAX_STREAM_MS);
}

function allowedStreamOrigin(origin: string): boolean {
  let host = "";
  try {
    ({ host } = new URL(origin));
  } catch {
    return false;
  }
  const productionHost = process.env.URL ? new URL(process.env.URL).host : "";
  if (productionHost && host === productionHost) {
    return true;
  }
  const siteName = process.env.SITE_NAME?.trim();
  if (
    siteName &&
    (host === `${siteName}.netlify.app` ||
      host.endsWith(`--${siteName}.netlify.app`))
  ) {
    return true;
  }
  return host.startsWith("localhost:") || host.startsWith("127.0.0.1:");
}

function netlifyFunctionBase(): string | null {
  // Request origin is the deploy the player is on. Netlify runtime only
  // exposes URL, which is the production site, not a preview or branch URL.
  const requestOrigin = currentRequestOrigin();
  if (requestOrigin) {
    return allowedStreamOrigin(requestOrigin) ? requestOrigin : null;
  }
  return process.env.URL?.trim() || null;
}

function shouldInvokeNetlifyFunction(): boolean {
  // Netlify injects the site URL and site id into function runtime.
  return Boolean(
    netlifyFunctionBase() &&
      (process.env.NETLIFY === "true" ||
        process.env.NETLIFY_DEV === "true" ||
        process.env.SITE_ID)
  );
}

async function invokeNetlifyStreamJob(job: BuzzerStreamJob): Promise<boolean> {
  const base = netlifyFunctionBase();
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!(base && secret)) {
    return false;
  }
  const response = await fetch(
    `${base.replace(TRAILING_SLASH_RE, "")}/.netlify/functions/buzzer-stream-background`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(job),
    }
  );
  return response.ok || response.status === 202;
}

/**
 * Start the server clock for an open Buzzer prompt.
 * On Netlify this invokes a background function. Locally the Next.js process
 * runs the same loop, because `next dev` stays alive between requests.
 */
export async function startBuzzerStreamJob(match: MatchPublic): Promise<void> {
  const streamStartedAt = match.prompt_payload.stream_started_at;
  if (
    match.mode !== "buzzer" ||
    match.status !== "active" ||
    match.phase !== "open" ||
    match.prompt_payload.stream_complete ||
    !streamStartedAt
  ) {
    return;
  }
  const job: BuzzerStreamJob = {
    matchId: match.id,
    questionIndex: match.question_index,
    streamStartedAt,
  };
  try {
    if (shouldInvokeNetlifyFunction()) {
      await invokeNetlifyStreamJob(job);
    } else {
      void runBuzzerStreamLoop(job);
    }
  } catch {
    // The board stall fallback can still advance the public stream.
  }
}
