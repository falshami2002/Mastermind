import { NextResponse } from "next/server";
import { normalizeDisplayName, normalizeLobbyCode } from "@/lib/lobbies";
import { isUuid } from "@/lib/player-session";
import {
  isSupabaseConfigured,
  supabaseConfigErrorMessage,
} from "@/lib/supabase/env";
import { requireAuthUser } from "@/lib/supabase/require-user";
import { mapRpcError, mapRpcResultPayload } from "@/lib/supabase/rpc";
import type { LobbyWithPlayers } from "@/lib/supabase/types";

export const runtime = "nodejs";

type JoinLobbyBody = {
  code?: string;
  displayName?: string;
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

  let body: JoinLobbyBody;
  try {
    body = (await request.json()) as JoinLobbyBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const code = normalizeLobbyCode(body.code ?? "");
  const displayName = normalizeDisplayName(body.displayName ?? "");
  const clientId = body.clientId?.trim() ?? "";

  if (code.length < 4) {
    return NextResponse.json(
      { error: "Lobby code is required." },
      { status: 400 }
    );
  }
  if (displayName.length < 2) {
    return NextResponse.json(
      { error: "displayName must be at least 2 characters." },
      { status: 400 }
    );
  }
  if (!isUuid(clientId)) {
    return NextResponse.json(
      { error: "clientId must be a valid UUID." },
      { status: 400 }
    );
  }

  try {
    const { data, error } = await auth.supabase.rpc("join_lobby_by_code", {
      p_code: code,
      p_display_name: displayName,
      p_client_id: clientId,
    });

    if (error) {
      const mapped = mapRpcError(error);
      return NextResponse.json(
        { error: mapped.message },
        { status: mapped.status }
      );
    }

    const result = mapRpcResultPayload(data);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.message },
        { status: result.status }
      );
    }

    return NextResponse.json(
      { lobby: result.lobby as LobbyWithPlayers },
      { status: 200 }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to join lobby.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
