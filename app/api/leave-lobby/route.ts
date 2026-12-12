import { NextResponse } from "next/server";
import { isUuid } from "@/lib/player-session";
import {
  isSupabaseConfigured,
  supabaseConfigErrorMessage,
} from "@/lib/supabase/env";
import { mapRpcError } from "@/lib/supabase/rpc";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { LeaveLobbyResult } from "@/lib/supabase/types";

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

  let body: LeaveLobbyBody;
  try {
    body = (await request.json()) as LeaveLobbyBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const lobbyId = body.lobbyId?.trim() ?? "";
  const clientId = body.clientId?.trim() ?? "";

  if (!(isUuid(lobbyId) && isUuid(clientId))) {
    return NextResponse.json(
      { error: "lobbyId and clientId must be valid UUIDs." },
      { status: 400 }
    );
  }

  try {
    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase.rpc("leave_lobby", {
      p_lobby_id: lobbyId,
      p_client_id: clientId,
    });

    if (error) {
      const mapped = mapRpcError(error);
      return NextResponse.json(
        { error: mapped.message },
        { status: mapped.status }
      );
    }

    return NextResponse.json(data as LeaveLobbyResult, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to leave lobby.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
