import { NextResponse } from "next/server";
import { LobbyMutationError } from "@/lib/lobby-mutations";
import { getMatchmakingStatusForUser } from "@/lib/matchmaking-mutations";
import {
  isSupabaseConfigured,
  supabaseConfigErrorMessage,
} from "@/lib/supabase/env";
import { requireAuthUser } from "@/lib/supabase/require-user";

export const runtime = "nodejs";

export async function GET() {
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

  try {
    const result = await getMatchmakingStatusForUser(auth.user.id);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof LobbyMutationError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    const message =
      error instanceof Error ? error.message : "Failed to read queue status.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
