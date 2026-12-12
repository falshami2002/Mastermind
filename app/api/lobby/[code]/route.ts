import { NextResponse } from "next/server";
import {
  fetchLobbyByCode,
  fetchLobbyWithPlayers,
  normalizeLobbyCode,
} from "@/lib/lobbies";
import {
  isSupabaseConfigured,
  supabaseConfigErrorMessage,
} from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

type Params = {
  params: Promise<{ code: string }>;
};

export async function GET(_request: Request, { params }: Params) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: supabaseConfigErrorMessage() },
      { status: 503 }
    );
  }

  const { code: rawCode } = await params;
  const code = normalizeLobbyCode(rawCode);

  if (code.length < 4) {
    return NextResponse.json(
      { error: "Lobby code is required." },
      { status: 400 }
    );
  }

  try {
    const supabase = createServerSupabaseClient();
    const lobby = await fetchLobbyByCode(supabase, code);
    if (!lobby) {
      return NextResponse.json({ error: "Lobby not found." }, { status: 404 });
    }

    const withPlayers = await fetchLobbyWithPlayers(supabase, lobby.id);
    return NextResponse.json({ lobby: withPlayers }, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load lobby.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
