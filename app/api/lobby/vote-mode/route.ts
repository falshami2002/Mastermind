import { NextResponse } from "next/server";
import { isGameModeId } from "@/lib/game-modes";
import { LobbyMutationError } from "@/lib/lobby-mutations";
import { castModeVoteForUser } from "@/lib/matchmaking-mutations";
import { isUuid } from "@/lib/player-session";
import {
  isSupabaseConfigured,
  supabaseConfigErrorMessage,
} from "@/lib/supabase/env";
import { requireAuthUser } from "@/lib/supabase/require-user";

export const runtime = "nodejs";

type Body = {
  lobbyId?: string;
  mode?: string;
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

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const lobbyId = body.lobbyId?.trim() ?? "";
  const mode = body.mode?.trim() ?? "";

  if (!isUuid(lobbyId)) {
    return NextResponse.json(
      { error: "lobbyId must be a valid UUID." },
      { status: 400 }
    );
  }
  if (!isGameModeId(mode)) {
    return NextResponse.json({ error: "Unknown game mode." }, { status: 400 });
  }

  try {
    const lobby = await castModeVoteForUser({
      userId: auth.user.id,
      lobbyId,
      mode,
    });
    return NextResponse.json({ lobby });
  } catch (error) {
    if (error instanceof LobbyMutationError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    const message =
      error instanceof Error ? error.message : "Failed to cast vote.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
