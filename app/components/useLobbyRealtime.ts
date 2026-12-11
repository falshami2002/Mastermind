"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { LobbyPlayer, LobbyWithPlayers } from "@/lib/supabase/types";

type Options = {
  lobbyId: string | null;
  enabled?: boolean;
  initialLobby?: LobbyWithPlayers | null;
};

/**
 * Subscribes to lobby_players changes for a lobby via Supabase Realtime.
 * Replaces the former API Gateway WebSocket hook.
 */
export function useLobbyRealtime({
  lobbyId,
  enabled = true,
  initialLobby = null,
}: Options) {
  const [lobby, setLobby] = useState<LobbyWithPlayers | null>(initialLobby);
  const [players, setPlayers] = useState<LobbyPlayer[]>(initialLobby?.players ?? []);
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refreshGeneration = useRef(0);

  const refresh = useCallback(async () => {
    if (!lobbyId || !isSupabaseConfigured()) return;

    const generation = ++refreshGeneration.current;

    try {
      const supabase = createBrowserSupabaseClient();
      const { data: lobbyRow, error: lobbyError } = await supabase
        .from("lobbies")
        .select("*")
        .eq("id", lobbyId)
        .maybeSingle();

      if (generation !== refreshGeneration.current) return;

      if (lobbyError) throw lobbyError;
      if (!lobbyRow) {
        setError("Lobby not found.");
        return;
      }

      const { data: playerRows, error: playersError } = await supabase
        .from("lobby_players")
        .select("*")
        .eq("lobby_id", lobbyId)
        .order("joined_at", { ascending: true });

      if (generation !== refreshGeneration.current) return;

      if (playersError) throw playersError;

      const next: LobbyWithPlayers = {
        ...lobbyRow,
        players: playerRows ?? [],
      };
      setLobby(next);
      setPlayers(next.players);
      setError(null);
    } catch (err) {
      if (generation !== refreshGeneration.current) return;
      setError(err instanceof Error ? err.message : "Failed to refresh lobby.");
    }
  }, [lobbyId]);

  useEffect(() => {
    setLobby(initialLobby);
    setPlayers(initialLobby?.players ?? []);
  }, [initialLobby]);

  useEffect(() => {
    if (!enabled || !lobbyId) return;

    if (!isSupabaseConfigured()) {
      setError("Supabase is not configured.");
      setIsConnected(false);
      return;
    }

    let channel: RealtimeChannel | null = null;
    let cancelled = false;

    try {
      const supabase = createBrowserSupabaseClient();

      void refresh();

      channel = supabase
        .channel(`lobby:${lobbyId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "lobby_players",
            filter: `lobby_id=eq.${lobbyId}`,
          },
          () => {
            void refresh();
          },
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "lobbies",
            filter: `id=eq.${lobbyId}`,
          },
          () => {
            void refresh();
          },
        )
        .subscribe((status) => {
          if (cancelled) return;
          setIsConnected(status === "SUBSCRIBED");
          if (status === "CHANNEL_ERROR") {
            setError("Realtime subscription failed.");
          }
        });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to connect to Realtime.");
      setIsConnected(false);
    }

    return () => {
      cancelled = true;
      refreshGeneration.current += 1;
      if (channel) {
        void createBrowserSupabaseClient().removeChannel(channel);
      }
    };
  }, [enabled, lobbyId, refresh]);

  return { lobby, players, isConnected, error, refresh };
}
