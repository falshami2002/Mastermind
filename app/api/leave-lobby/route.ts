import { NextResponse } from "next/server";
import { LobbyMutationError, leaveLobbyForUser } from "@/lib/lobby-mutations";
import { isUuid } from "@/lib/player-session";
import {
  isSupabaseConfigured,
  supabaseConfigErrorMessage,
} from "@/lib/supabase/env";
import { requireAuthUser } from "@/lib/supabase/require-user";

export const runtime = "nodejs";

type LeaveLobbyBody = {
  lobbyId?: string;
  clientId?: string;
};

export async function POST(request: Request) {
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

  let body: LeaveLobbyBody;
  try {
    body = (await request.json()) as LeaveLobbyBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const lobbyId = body.lobbyId?.trim() ?? "";
  const clientId = body.clientId?.trim() ?? "";

  if (!isUuid(lobbyId)) {
    return NextResponse.json(
      { error: "lobbyId must be a valid UUID." },
      { status: 400 }
    );
  }
  if (clientId && !isUuid(clientId)) {
    return NextResponse.json(
      { error: "clientId must be a valid UUID." },
      { status: 400 }
    );
  }

  try {
    const result = await leaveLobbyForUser({
      userId: auth.user.id,
      lobbyId,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (error instanceof LobbyMutationError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    const message =
      error instanceof Error ? error.message : "Failed to leave lobby.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
