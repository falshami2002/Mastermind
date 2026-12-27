import type { BuzzerStreamJob } from "../../lib/buzzer-stream";
import { runBuzzerStreamLoop } from "../../lib/buzzer-stream";

function readJob(body: unknown): BuzzerStreamJob | null {
  if (!body || typeof body !== "object") {
    return null;
  }
  const row = body as Record<string, unknown>;
  if (
    typeof row.matchId !== "string" ||
    typeof row.questionIndex !== "number" ||
    typeof row.streamStartedAt !== "string"
  ) {
    return null;
  }
  return {
    matchId: row.matchId,
    questionIndex: row.questionIndex,
    streamStartedAt: row.streamStartedAt,
  };
}

export default async (request: Request) => {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const authorization = request.headers.get("authorization");
  // Return success on bad auth so Netlify does not retry a rejected invoke.
  if (!secret || authorization !== `Bearer ${secret}`) {
    return;
  }
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return;
  }
  const job = readJob(payload);
  if (!job) {
    return;
  }
  try {
    await runBuzzerStreamLoop(job);
  } catch {
    // A later board refresh or stall fallback can publish the current prefix.
  }
};
