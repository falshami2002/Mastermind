import { NextResponse } from "next/server";
import { isUuid } from "@/lib/player-session";
import {
  isSupabaseConfigured,
  supabaseConfigErrorMessage,
} from "@/lib/supabase/env";
import { requireAuthUser } from "@/lib/supabase/require-user";
import { mapRpcError } from "@/lib/supabase/rpc";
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

  const auth = await requireAuthUser();
  if (!auth.ok) {
    return auth.response;
  }

  let body: LeaveLobbyBody;
  try {
    body = (await request.json()) as LeaveLobbyBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const lobbyId = body.lobbyId?.trim() ?? "";
  const clientId = body.clientId?.trim() ?? "";

  if (!isUuid(lobbyId)) {
    return NextResponse.json(
      { error: "lobbyId must be a valid UUID." },
      { status: 400 }
    );
  }
  if (clientId && !isUuid(clientId)) {
    return NextResponse.json(
      { error: "clientId must be a valid UUID." },
      { status: 400 }
    );
  }

  try {
    const { data, error } = await auth.supabase.rpc("leave_lobby", {
      p_lobby_id: lobbyId,
      p_client_id: clientId || undefined,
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
