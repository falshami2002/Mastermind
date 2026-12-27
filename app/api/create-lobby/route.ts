import { NextResponse } from "next/server";
import { ensureDisplayName } from "@/lib/display-names";
import { createLobbyForUser, LobbyMutationError } from "@/lib/lobby-mutations";
import { isUuid } from "@/lib/player-session";
import { clientIp, rateLimitResponse, takeRateLimit } from "@/lib/rate-limit";
import {
  isSupabaseConfigured,
  supabaseConfigErrorMessage,
} from "@/lib/supabase/env";
import { requireAuthUser } from "@/lib/supabase/require-user";

export const runtime = "nodejs";

type CreateLobbyBody = {
  displayName?: string;
  maxPlayers?: number;
  clientId?: string;
};

export async function POST(request: Request) {
  const limited = takeRateLimit(
    `create-lobby:${clientIp(request)}`,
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

  let body: CreateLobbyBody;
  try {
    body = (await request.json()) as CreateLobbyBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const displayName = ensureDisplayName(body.displayName ?? "");
  // 1v1 matches only seat two players.
  const maxPlayers = 2;
  const clientId = body.clientId?.trim() ?? "";

  if (!isUuid(clientId)) {
    return NextResponse.json(
      { error: "clientId must be a valid UUID." },
      { status: 400 }
    );
  }

  try {
    const lobby = await createLobbyForUser({
      userId: auth.user.id,
      displayName,
      clientId,
      maxPlayers,
    });
    return NextResponse.json({ lobby }, { status: 201 });
  } catch (error) {
    if (error instanceof LobbyMutationError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    const message =
      error instanceof Error ? error.message : "Failed to create lobby.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
