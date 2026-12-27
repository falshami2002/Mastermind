import { NextResponse } from "next/server";
import { ensureDisplayName } from "@/lib/display-names";
import { LobbyMutationError } from "@/lib/lobby-mutations";
import { enqueueMatchmakingForUser } from "@/lib/matchmaking-mutations";
import { isUuid } from "@/lib/player-session";
import { clientIp, rateLimitResponse, takeRateLimit } from "@/lib/rate-limit";
import {
  isSupabaseConfigured,
  supabaseConfigErrorMessage,
} from "@/lib/supabase/env";
import { requireAuthUser } from "@/lib/supabase/require-user";

export const runtime = "nodejs";

type Body = {
  displayName?: string;
  clientId?: string;
};

export async function POST(request: Request) {
  const limited = takeRateLimit(
    `matchmaking-enqueue:${clientIp(request)}`,
    10,
    60_000
  );
  if (!limited.ok) {
    return rateLimitResponse(limited.retryAfterSec);
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: supabaseConfigErrorMessage() },
      { status: 503 }
    );
  }

  const auth = await requireAuthUser();
  if (!auth.ok) {
    return auth.response;
  }

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const displayName = ensureDisplayName(body.displayName ?? "");
  const clientId = body.clientId?.trim() ?? "";

  if (!isUuid(clientId)) {
    return NextResponse.json(
      { error: "clientId must be a valid UUID." },
      { status: 400 }
    );
  }

  try {
    const result = await enqueueMatchmakingForUser({
      userId: auth.user.id,
      displayName,
      clientId,
    });
    return NextResponse.json(result, {
      status: result.matched ? 201 : 200,
    });
  } catch (error) {
    if (error instanceof LobbyMutationError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    const message =
      error instanceof Error ? error.message : "Failed to enqueue.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
