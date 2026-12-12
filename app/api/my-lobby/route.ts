import { NextResponse } from "next/server";
import {
  isSupabaseConfigured,
  supabaseConfigErrorMessage,
} from "@/lib/supabase/env";
import { requireAuthUser } from "@/lib/supabase/require-user";
import { mapRpcError } from "@/lib/supabase/rpc";
import type { LobbyWithPlayers } from "@/lib/supabase/types";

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
    const { data, error } = await auth.supabase.rpc("my_active_lobby");

    if (error) {
      const mapped = mapRpcError(error);
      return NextResponse.json(
        { error: mapped.message },
        { status: mapped.status }
      );
    }

    return NextResponse.json(
      { lobby: (data as LobbyWithPlayers | null) ?? null },
      { status: 200 }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load your lobby.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
