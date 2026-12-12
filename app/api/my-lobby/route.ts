import { NextResponse } from "next/server";
import {
  LobbyMutationError,
  myActiveLobbyForUser,
} from "@/lib/lobby-mutations";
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
    const lobby = await myActiveLobbyForUser(auth.user.id);
    return NextResponse.json({ lobby }, { status: 200 });
  } catch (error) {
    if (error instanceof LobbyMutationError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    const message =
      error instanceof Error ? error.message : "Failed to load your lobby.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
