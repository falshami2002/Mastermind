import { NextResponse } from "next/server";
import {
  fetchLobbyWithPlayers,
  generateLobbyCode,
  normalizeDisplayName,
} from "@/lib/lobbies";
import { isSupabaseConfigured, supabaseConfigErrorMessage } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

type CreateLobbyBody = {
  displayName?: string;
  maxPlayers?: number;
};

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: supabaseConfigErrorMessage() }, { status: 503 });
  }

  let body: CreateLobbyBody;
  try {
    body = (await request.json()) as CreateLobbyBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const displayName = normalizeDisplayName(body.displayName ?? "");
  if (displayName.length < 2) {
    return NextResponse.json(
      { error: "displayName must be at least 2 characters." },
      { status: 400 },
    );
  }

  const maxPlayers = Number(body.maxPlayers ?? 4);
  if (!Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > 8) {
    return NextResponse.json(
      { error: "maxPlayers must be an integer between 2 and 8." },
      { status: 400 },
    );
  }

  try {
    const supabase = createServerSupabaseClient();

    let lobbyId: string | null = null;
    let lobbyCode: string | null = null;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = generateLobbyCode();
      const { data, error } = await supabase
        .from("lobbies")
        .insert({
          code,
          host_name: displayName,
          max_players: maxPlayers,
          status: "open",
        })
        .select("id, code")
        .single();

      if (!error && data) {
        lobbyId = data.id;
        lobbyCode = data.code;
        break;
      }

      // Unique violation on code — retry with a new code.
      if (error?.code !== "23505") {
        throw error;
      }
    }

    if (!lobbyId || !lobbyCode) {
      return NextResponse.json(
        { error: "Could not allocate a unique lobby code. Try again." },
        { status: 500 },
      );
    }

    const { error: playerError } = await supabase.from("lobby_players").insert({
      lobby_id: lobbyId,
      display_name: displayName,
      is_host: true,
    });

    if (playerError) throw playerError;

    const lobby = await fetchLobbyWithPlayers(supabase, lobbyId);
    return NextResponse.json({ lobby }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to create lobby.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
