import { isGameModeId } from "@/lib/game-modes";
import { normalizeDisplayName } from "@/lib/lobbies";
import { LobbyMutationError } from "@/lib/lobby-mutations";
import { mapRpcError } from "@/lib/supabase/rpc";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { LobbyWithPlayers } from "@/lib/supabase/types";

function adminClient() {
  return createServerSupabaseClient();
}

function throwMapped(error: { message?: string; code?: string }): never {
  const mapped = mapRpcError(error);
  throw new LobbyMutationError(mapped.message, mapped.status);
}

export type MatchmakingResult = {
  matched: boolean;
  waiting: boolean;
  lobby: LobbyWithPlayers | null;
};

export async function enqueueMatchmakingForUser(input: {
  userId: string;
  displayName: string;
  clientId: string;
}): Promise<MatchmakingResult> {
  const displayName = normalizeDisplayName(input.displayName);
  const { data, error } = await adminClient().rpc("enqueue_matchmaking", {
    p_user_id: input.userId,
    p_display_name: displayName,
    p_client_id: input.clientId,
  });

  if (error) {
    throwMapped(error);
  }

  const payload = data as MatchmakingResult | null;
  return {
    matched: Boolean(payload?.matched),
    waiting: Boolean(payload?.waiting),
    lobby: (payload?.lobby as LobbyWithPlayers | null) ?? null,
  };
}

export async function cancelMatchmakingForUser(
  userId: string
): Promise<{ waiting: false }> {
  const { error } = await adminClient().rpc("cancel_matchmaking", {
    p_user_id: userId,
  });
  if (error) {
    throwMapped(error);
  }
  return { waiting: false };
}

export async function getMatchmakingStatusForUser(
  userId: string
): Promise<MatchmakingResult> {
  const { data, error } = await adminClient().rpc("get_matchmaking_status", {
    p_user_id: userId,
  });
  if (error) {
    throwMapped(error);
  }
  const payload = data as MatchmakingResult | null;
  return {
    matched: Boolean(payload?.matched),
    waiting: Boolean(payload?.waiting),
    lobby: (payload?.lobby as LobbyWithPlayers | null) ?? null,
  };
}

export async function castModeVoteForUser(input: {
  userId: string;
  lobbyId: string;
  mode: string;
}): Promise<LobbyWithPlayers> {
  if (!isGameModeId(input.mode)) {
    throw new LobbyMutationError("Unknown game mode.", 400);
  }

  const { data, error } = await adminClient().rpc("cast_mode_vote", {
    p_user_id: input.userId,
    p_lobby_id: input.lobbyId,
    p_mode: input.mode,
  });

  if (error) {
    throwMapped(error);
  }

  if (data && typeof data === "object" && "id" in (data as object)) {
    return data as LobbyWithPlayers;
  }

  throw new LobbyMutationError("Empty vote response.", 500);
}

export async function setSeriesModesForUser(input: {
  userId: string;
  lobbyId: string;
  modes: string[];
}): Promise<LobbyWithPlayers> {
  for (const mode of input.modes) {
    if (!isGameModeId(mode)) {
      throw new LobbyMutationError("Unknown game mode.", 400);
    }
  }
  if (input.modes.length < 1) {
    throw new LobbyMutationError("Pick at least one game mode.", 400);
  }

  const { data, error } = await adminClient().rpc("set_series_modes", {
    p_user_id: input.userId,
    p_lobby_id: input.lobbyId,
    p_modes: input.modes,
  });

  if (error) {
    throwMapped(error);
  }

  if (data && typeof data === "object" && "id" in (data as object)) {
    return data as LobbyWithPlayers;
  }

  throw new LobbyMutationError("Empty playlist response.", 500);
}
