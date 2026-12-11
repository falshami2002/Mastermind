import { NextResponse } from "next/server";
import {
  fetchLobbyByCode,
  fetchLobbyWithPlayers,
  normalizeDisplayName,
  normalizeLobbyCode,
} from "@/lib/lobbies";
import { isSupabaseConfigured, supabaseConfigErrorMessage } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

type JoinLobbyBody = {
  code?: string;
  displayName?: string;
};

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: supabaseConfigErrorMessage() }, { status: 503 });
  }

  let body: JoinLobbyBody;
  try {
    body = (await request.json()) as JoinLobbyBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const code = normalizeLobbyCode(body.code ?? "");
  const displayName = normalizeDisplayName(body.displayName ?? "");

  if (code.length < 4) {
    return NextResponse.json({ error: "Lobby code is required." }, { status: 400 });
  }
  if (displayName.length < 2) {
    return NextResponse.json(
      { error: "displayName must be at least 2 characters." },
      { status: 400 },
    );
  }

  try {
    const supabase = createServerSupabaseClient();
    const lobby = await fetchLobbyByCode(supabase, code);

    if (!lobby) {
      return NextResponse.json({ error: "Lobby not found." }, { status: 404 });
    }
    if (lobby.status !== "open") {
      return NextResponse.json(
        { error: `Lobby is ${lobby.status} and cannot be joined.` },
        { status: 409 },
      );
    }

    const existing = await fetchLobbyWithPlayers(supabase, lobby.id);
    if (!existing) {
      return NextResponse.json({ error: "Lobby not found." }, { status: 404 });
    }

    const alreadyIn = existing.players.some(
      (player) => player.display_name.toLowerCase() === displayName.toLowerCase(),
    );
    if (alreadyIn) {
      return NextResponse.json(
        { error: "That display name is already in this lobby." },
        { status: 409 },
      );
    }

    if (existing.players.length >= lobby.max_players) {
      await supabase.from("lobbies").update({ status: "full" }).eq("id", lobby.id);
      return NextResponse.json({ error: "Lobby is full." }, { status: 409 });
    }

    const { error: playerError } = await supabase.from("lobby_players").insert({
      lobby_id: lobby.id,
      display_name: displayName,
      is_host: false,
    });

    if (playerError) {
      if (playerError.code === "23505") {
        return NextResponse.json(
          { error: "That display name is already in this lobby." },
          { status: 409 },
        );
      }
      throw playerError;
    }

    const updated = await fetchLobbyWithPlayers(supabase, lobby.id);
    if (updated && updated.players.length >= updated.max_players) {
      await supabase.from("lobbies").update({ status: "full" }).eq("id", lobby.id);
      updated.status = "full";
    }

    return NextResponse.json({ lobby: updated }, { status: 200 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to join lobby.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
