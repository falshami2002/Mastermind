import { NextResponse } from "next/server";
import { normalizeDisplayName } from "@/lib/lobbies";
import { isUuid } from "@/lib/player-session";
import {
  isSupabaseConfigured,
  supabaseConfigErrorMessage,
} from "@/lib/supabase/env";
import { requireAuthUser } from "@/lib/supabase/require-user";
import { mapRpcError } from "@/lib/supabase/rpc";
import type { LobbyWithPlayers } from "@/lib/supabase/types";

export const runtime = "nodejs";

type CreateLobbyBody = {
  displayName?: string;
  maxPlayers?: number;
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
      { status: 400 }
    );
  }

  const maxPlayers = Number(body.maxPlayers ?? 4);
  if (!Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > 8) {
    return NextResponse.json(
      { error: "maxPlayers must be an integer between 2 and 8." },
      { status: 400 }
    );
  }

  const clientId = body.clientId?.trim() ?? "";
  if (!isUuid(clientId)) {
    return NextResponse.json(
      { error: "clientId must be a valid UUID." },
      { status: 400 }
    );
  }

  try {
    const { data, error } = await auth.supabase.rpc("create_lobby", {
      p_display_name: displayName,
      p_max_players: maxPlayers,
      p_client_id: clientId,
    });

    if (error) {
      const mapped = mapRpcError(error);
      return NextResponse.json(
        { error: mapped.message },
        { status: mapped.status }
      );
    }

    return NextResponse.json(
      { lobby: data as LobbyWithPlayers },
      { status: 201 }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to create lobby.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
