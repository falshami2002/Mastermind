import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Database,
  Lobby,
  LobbyPlayer,
  LobbyWithPlayers,
} from "@/lib/supabase/types";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Public player columns — never select client_id for browser/API payloads. */
export const PUBLIC_PLAYER_COLUMNS =
  "id, lobby_id, display_name, is_host, joined_at" as const;

export function normalizeDisplayName(name: string): string {
  return name.trim().replace(/\s+/gu, " ").slice(0, 24);
}

export function normalizeLobbyCode(code: string): string {
  return code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/gu, "")
    .slice(0, 8);
}

export function generateLobbyCode(length = 6): string {
  let code = "";
  for (let i = 0; i < length; i += 1) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

export async function fetchLobbyWithPlayers(
  supabase: SupabaseClient<Database>,
  lobbyId: string
): Promise<LobbyWithPlayers | null> {
  const { data: lobby, error: lobbyError } = await supabase
    .from("lobbies")
    .select("*")
    .eq("id", lobbyId)
    .maybeSingle();

  if (lobbyError) {
    throw lobbyError;
  }
  if (!lobby) {
    return null;
  }

  const { data: players, error: playersError } = await supabase
    .from("lobby_players")
    .select(PUBLIC_PLAYER_COLUMNS)
    .eq("lobby_id", lobbyId)
    .order("joined_at", { ascending: true });

  if (playersError) {
    throw playersError;
  }

  return {
    ...(lobby as Lobby),
    players: ((players ?? []) as Omit<LobbyPlayer, "client_id">[]).map(
      (player) => ({
        ...player,
        client_id: null,
      })
    ),
  };
}

export async function fetchLobbyByCode(
  supabase: SupabaseClient<Database>,
  code: string
): Promise<Lobby | null> {
  const { data, error } = await supabase
    .from("lobbies")
    .select("*")
    .eq("code", code)
    .maybeSingle();

  if (error) {
    throw error;
  }
  return (data as Lobby | null) ?? null;
}
