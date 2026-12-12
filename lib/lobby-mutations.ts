import type { SupabaseClient } from "@supabase/supabase-js";
import {
  fetchLobbyWithPlayers,
  generateLobbyCode,
  normalizeDisplayName,
  normalizeLobbyCode,
  PUBLIC_PLAYER_COLUMNS,
} from "@/lib/lobbies";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type {
  LeaveLobbyResult,
  Lobby,
  LobbyPlayer,
  LobbyWithPlayers,
} from "@/lib/supabase/types";

export class LobbyMutationError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "LobbyMutationError";
    this.status = status;
  }
}

function adminClient(): SupabaseClient {
  return createServerSupabaseClient();
}

function toPublicLobby(
  lobby: LobbyWithPlayers,
  yourPlayerId: string | null
): LobbyWithPlayers {
  return {
    ...lobby,
    your_player_id: yourPlayerId,
    players: lobby.players.map((player) => ({
      ...player,
      client_id: null,
      user_id: null,
    })),
  };
}

/** Remove every seat for this Auth user except an optional lobby. */
async function leaveOtherSeats(
  supabase: SupabaseClient,
  userId: string,
  exceptLobbyId?: string
): Promise<void> {
  let query = supabase.from("lobby_players").delete().eq("user_id", userId);
  if (exceptLobbyId) {
    query = query.neq("lobby_id", exceptLobbyId);
  }
  const { error } = await query;
  if (error) {
    throw error;
  }
}

async function loadPlayers(
  supabase: SupabaseClient,
  lobbyId: string
): Promise<LobbyPlayer[]> {
  const { data, error } = await supabase
    .from("lobby_players")
    .select(`${PUBLIC_PLAYER_COLUMNS}, user_id, client_id`)
    .eq("lobby_id", lobbyId)
    .order("joined_at", { ascending: true });
  if (error) {
    throw error;
  }
  return (data ?? []) as LobbyPlayer[];
}

export async function createLobbyForUser(input: {
  userId: string;
  displayName: string;
  clientId: string;
  maxPlayers: number;
}): Promise<LobbyWithPlayers> {
  const displayName = normalizeDisplayName(input.displayName);
  if (displayName.length < 2) {
    throw new LobbyMutationError(
      "displayName must be at least 2 characters.",
      400
    );
  }
  if (
    !Number.isInteger(input.maxPlayers) ||
    input.maxPlayers < 2 ||
    input.maxPlayers > 8
  ) {
    throw new LobbyMutationError(
      "maxPlayers must be an integer between 2 and 8.",
      400
    );
  }

  const supabase = adminClient();
  await leaveOtherSeats(supabase, input.userId);

  const lobby = await insertLobbyWithUniqueCode(supabase, {
    hostName: displayName,
    maxPlayers: input.maxPlayers,
    attemptsLeft: 8,
  });

  const { data: player, error: playerError } = await supabase
    .from("lobby_players")
    .insert({
      lobby_id: lobby.id,
      display_name: displayName,
      is_host: true,
      client_id: input.clientId,
      user_id: input.userId,
    })
    .select("id")
    .maybeSingle();

  if (playerError || !player) {
    await supabase.from("lobbies").delete().eq("id", lobby.id);
    if (playerError?.code === "23505") {
      throw new LobbyMutationError(
        "You already have an active lobby seat.",
        409
      );
    }
    throw playerError ?? new Error("Failed to create host seat.");
  }

  const withPlayers = await fetchLobbyWithPlayers(supabase, lobby.id);
  if (!withPlayers) {
    throw new Error("Created lobby but failed to reload it.");
  }
  return toPublicLobby(withPlayers, player.id);
}

export async function joinLobbyForUser(input: {
  userId: string;
  code: string;
  displayName: string;
  clientId: string;
}): Promise<LobbyWithPlayers> {
  const code = normalizeLobbyCode(input.code);
  const displayName = normalizeDisplayName(input.displayName);
  if (code.length < 4) {
    throw new LobbyMutationError("Lobby code is required.", 400);
  }
  if (displayName.length < 2) {
    throw new LobbyMutationError(
      "displayName must be at least 2 characters.",
      400
    );
  }

  const supabase = adminClient();

  const { data: lobbyRow, error: lobbyError } = await supabase
    .from("lobbies")
    .select("*")
    .eq("code", code)
    .maybeSingle();

  if (lobbyError) {
    throw lobbyError;
  }
  if (!lobbyRow) {
    throw new LobbyMutationError("Lobby not found.", 404);
  }

  const lobby = lobbyRow as Lobby;
  if (lobby.status === "closed") {
    throw new LobbyMutationError("Lobby is closed and cannot be joined.", 409);
  }

  const players = await loadPlayers(supabase, lobby.id);
  const existing = players.find((player) => player.user_id === input.userId);

  if (existing) {
    await leaveOtherSeats(supabase, input.userId, lobby.id);
    const nameTaken = players.some(
      (player) =>
        player.id !== existing.id &&
        player.display_name.toLowerCase() === displayName.toLowerCase()
    );
    if (
      !nameTaken &&
      (existing.display_name !== displayName ||
        existing.client_id !== input.clientId)
    ) {
      const { error: updateError } = await supabase
        .from("lobby_players")
        .update({ display_name: displayName, client_id: input.clientId })
        .eq("id", existing.id);
      if (updateError && updateError.code !== "23505") {
        throw updateError;
      }
    }

    const withPlayers = await fetchLobbyWithPlayers(supabase, lobby.id);
    if (!withPlayers) {
      throw new LobbyMutationError("Lobby not found.", 404);
    }
    return toPublicLobby(withPlayers, existing.id);
  }

  if (lobby.status !== "open") {
    throw new LobbyMutationError(
      `Lobby is ${lobby.status} and cannot be joined.`,
      409
    );
  }

  await leaveOtherSeats(supabase, input.userId);

  const freshPlayers = await loadPlayers(supabase, lobby.id);
  if (freshPlayers.length >= lobby.max_players) {
    await supabase
      .from("lobbies")
      .update({ status: "full" })
      .eq("id", lobby.id);
    throw new LobbyMutationError("Lobby is full.", 409);
  }

  if (
    freshPlayers.some(
      (player) =>
        player.display_name.toLowerCase() === displayName.toLowerCase()
    )
  ) {
    throw new LobbyMutationError(
      "That display name is already in this lobby.",
      409
    );
  }

  const makeHost =
    freshPlayers.length === 0 || !freshPlayers.some((player) => player.is_host);

  const { data: inserted, error: insertError } = await supabase
    .from("lobby_players")
    .insert({
      lobby_id: lobby.id,
      display_name: displayName,
      is_host: makeHost,
      client_id: input.clientId,
      user_id: input.userId,
    })
    .select("id")
    .maybeSingle();

  if (insertError || !inserted) {
    if (insertError?.code === "23505") {
      throw new LobbyMutationError(
        "Could not join lobby (seat conflict). Try again.",
        409
      );
    }
    throw insertError ?? new Error("Failed to join lobby.");
  }

  if (makeHost) {
    await supabase
      .from("lobbies")
      .update({ host_name: displayName })
      .eq("id", lobby.id);
  }

  const afterCount = freshPlayers.length + 1;
  if (afterCount >= lobby.max_players) {
    await supabase
      .from("lobbies")
      .update({ status: "full" })
      .eq("id", lobby.id);
  }

  const withPlayers = await fetchLobbyWithPlayers(supabase, lobby.id);
  if (!withPlayers) {
    throw new LobbyMutationError("Lobby not found.", 404);
  }
  return toPublicLobby(withPlayers, inserted.id);
}

export async function leaveLobbyForUser(input: {
  userId: string;
  lobbyId: string;
}): Promise<LeaveLobbyResult> {
  const supabase = adminClient();

  const { data: lobbyRow, error: lobbyError } = await supabase
    .from("lobbies")
    .select("*")
    .eq("id", input.lobbyId)
    .maybeSingle();

  if (lobbyError) {
    throw lobbyError;
  }
  if (!lobbyRow) {
    throw new LobbyMutationError("Lobby not found.", 404);
  }

  const { data: seat, error: seatError } = await supabase
    .from("lobby_players")
    .select("id")
    .eq("lobby_id", input.lobbyId)
    .eq("user_id", input.userId)
    .maybeSingle();

  if (seatError) {
    throw seatError;
  }
  if (!seat) {
    return { left: true, lobby: null };
  }

  const { error: deleteError } = await supabase
    .from("lobby_players")
    .delete()
    .eq("id", seat.id);
  if (deleteError) {
    throw deleteError;
  }
  // AFTER DELETE trigger repairs host / status.

  const withPlayers = await fetchLobbyWithPlayers(supabase, input.lobbyId);
  if (!withPlayers || withPlayers.status === "closed") {
    return { left: true, lobby: null };
  }
  return { left: true, lobby: toPublicLobby(withPlayers, null) };
}

export async function myActiveLobbyForUser(
  userId: string
): Promise<LobbyWithPlayers | null> {
  const supabase = adminClient();

  const { data: seats, error } = await supabase
    .from("lobby_players")
    .select("id, lobby_id")
    .eq("user_id", userId)
    .order("joined_at", { ascending: false });

  if (error) {
    throw error;
  }
  if (!seats?.length) {
    return null;
  }

  const lobbyIds = seats.map((row) => row.lobby_id);
  const { data: lobbyRows, error: lobbyError } = await supabase
    .from("lobbies")
    .select("id, status")
    .in("id", lobbyIds);

  if (lobbyError) {
    throw lobbyError;
  }

  const openIds = new Set(
    (lobbyRows ?? [])
      .filter((row) => row.status !== "closed")
      .map((row) => row.id)
  );
  const seat = seats.find((row) => openIds.has(row.lobby_id));
  if (!seat) {
    return null;
  }

  const withPlayers = await fetchLobbyWithPlayers(supabase, seat.lobby_id);
  if (!(withPlayers && withPlayers.status !== "closed")) {
    return null;
  }
  return toPublicLobby(withPlayers, seat.id);
}

async function insertLobbyWithUniqueCode(
  supabase: SupabaseClient,
  input: { hostName: string; maxPlayers: number; attemptsLeft: number }
): Promise<Lobby> {
  if (input.attemptsLeft <= 0) {
    throw new LobbyMutationError(
      "Could not allocate a unique lobby code. Try again.",
      500
    );
  }

  const code = generateLobbyCode(6);
  const { data, error } = await supabase
    .from("lobbies")
    .insert({
      code,
      host_name: input.hostName,
      max_players: input.maxPlayers,
      status: "open",
    })
    .select("*")
    .maybeSingle();

  if (!error && data) {
    return data as Lobby;
  }
  if (error && error.code !== "23505") {
    throw error;
  }

  return insertLobbyWithUniqueCode(supabase, {
    ...input,
    attemptsLeft: input.attemptsLeft - 1,
  });
}
