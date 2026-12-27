import { NextResponse } from "next/server";
import { ensureDisplayName } from "@/lib/display-names";
import { normalizeLobbyCode } from "@/lib/lobbies";
import { joinLobbyForUser, LobbyMutationError } from "@/lib/lobby-mutations";
import { isUuid } from "@/lib/player-session";
import { clientIp, rateLimitResponse, takeRateLimit } from "@/lib/rate-limit";
import {
  isSupabaseConfigured,
  supabaseConfigErrorMessage,
} from "@/lib/supabase/env";
import { requireAuthUser } from "@/lib/supabase/require-user";

export const runtime = "nodejs";

type JoinLobbyBody = {
  code?: string;
  displayName?: string;
  clientId?: string;
};

export async function POST(request: Request) {
  const limited = takeRateLimit(`join-lobby:${clientIp(request)}`, 20, 60_000);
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

  let body: JoinLobbyBody;
  try {
    body = (await request.json()) as JoinLobbyBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const code = normalizeLobbyCode(body.code ?? "");
  const displayName = ensureDisplayName(body.displayName ?? "");
  const clientId = body.clientId?.trim() ?? "";

  if (!isUuid(clientId)) {
    return NextResponse.json(
      { error: "clientId must be a valid UUID." },
      { status: 400 }
    );
  }

  try {
    const lobby = await joinLobbyForUser({
      userId: auth.user.id,
      code,
      displayName,
      clientId,
    });
    return NextResponse.json({ lobby }, { status: 200 });
  } catch (error) {
    if (error instanceof LobbyMutationError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    const message =
      error instanceof Error ? error.message : "Failed to join lobby.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
