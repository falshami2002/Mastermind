import { ensureDisplayName } from "@/lib/display-names";
import { normalizeLobbyCode } from "@/lib/lobbies";
import { mapRpcError, mapRpcResultPayload } from "@/lib/supabase/rpc";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { LeaveLobbyResult, LobbyWithPlayers } from "@/lib/supabase/types";

export class LobbyMutationError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "LobbyMutationError";
    this.status = status;
  }
}

function adminClient() {
  return createServerSupabaseClient();
}

function throwMapped(error: { message?: string; code?: string }): never {
  const mapped = mapRpcError(error);
  throw new LobbyMutationError(mapped.message, mapped.status);
}

/**
 * Next.js authorizes the cookie user, then these call service-role RPCs that
 * take p_user_id and run atomically (locks + single transaction).
 */
export async function createLobbyForUser(input: {
  userId: string;
  displayName: string;
  clientId: string;
  maxPlayers: number;
}): Promise<LobbyWithPlayers> {
  const displayName = ensureDisplayName(input.displayName);
  const { data, error } = await adminClient().rpc("create_lobby", {
    p_user_id: input.userId,
    p_display_name: displayName,
    p_max_players: input.maxPlayers,
    p_client_id: input.clientId,
  });

  if (error) {
    throwMapped(error);
  }

  return data as LobbyWithPlayers;
}

export async function joinLobbyForUser(input: {
  userId: string;
  code: string;
  displayName: string;
  clientId: string;
}): Promise<LobbyWithPlayers> {
  const code = normalizeLobbyCode(input.code);
  const displayName = ensureDisplayName(input.displayName);
  const { data, error } = await adminClient().rpc("join_lobby_by_code", {
    p_user_id: input.userId,
    p_code: code,
    p_display_name: displayName,
    p_client_id: input.clientId,
  });

  if (error) {
    throwMapped(error);
  }

  const result = mapRpcResultPayload(data);
  if (!result.ok) {
    throw new LobbyMutationError(result.message, result.status);
  }

  return result.lobby as LobbyWithPlayers;
}

export async function leaveLobbyForUser(input: {
  userId: string;
  lobbyId: string;
}): Promise<LeaveLobbyResult> {
  const { data, error } = await adminClient().rpc("leave_lobby", {
    p_user_id: input.userId,
    p_lobby_id: input.lobbyId,
  });

  if (error) {
    throwMapped(error);
  }

  return data as LeaveLobbyResult;
}

export async function myActiveLobbyForUser(
  userId: string
): Promise<LobbyWithPlayers | null> {
  const { data, error } = await adminClient().rpc("my_active_lobby", {
    p_user_id: userId,
  });

  if (error) {
    throwMapped(error);
  }

  return (data as LobbyWithPlayers | null) ?? null;
}
