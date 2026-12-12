"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState } from "react";
import { PUBLIC_PLAYER_COLUMNS } from "@/lib/lobbies";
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
  const [players, setPlayers] = useState<LobbyPlayer[]>(
    initialLobby?.players ?? []
  );
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refreshRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    setLobby(initialLobby);
    setPlayers(initialLobby?.players ?? []);
  }, [initialLobby]);

  useEffect(() => {
    if (!(enabled && lobbyId)) {
      refreshRef.current = async () => {};
      setIsConnected(false);
      setLobby(null);
      setPlayers([]);
      return;
    }

    if (!isSupabaseConfigured()) {
      setError("Supabase is not configured.");
      setIsConnected(false);
      refreshRef.current = async () => {};
      return;
    }

    const subscribedLobbyId = lobbyId;
    let channel: RealtimeChannel | null = null;
    let cancelled = false;
    let generation = 0;

    const refreshForLobby = async () => {
      if (cancelled) {
        return;
      }
      const myGeneration = ++generation;

      try {
        const supabase = createBrowserSupabaseClient();
        const { data: lobbyRow, error: lobbyError } = await supabase
          .from("lobbies")
          .select("*")
          .eq("id", subscribedLobbyId)
          .maybeSingle();

        if (cancelled || myGeneration !== generation) {
          return;
        }

        if (lobbyError) {
          throw lobbyError;
        }
        if (!lobbyRow) {
          setError("Lobby not found.");
          return;
        }

        const { data: playerRows, error: playersError } = await supabase
          .from("lobby_players")
          .select(PUBLIC_PLAYER_COLUMNS)
          .eq("lobby_id", subscribedLobbyId)
          .order("joined_at", { ascending: true });

        if (cancelled || myGeneration !== generation) {
          return;
        }

        if (playersError) {
          throw playersError;
        }

        const next: LobbyWithPlayers = {
          ...lobbyRow,
          players: (playerRows ?? []).map((player) => ({
            ...player,
            client_id: null,
          })),
        };
        setLobby(next);
        setPlayers(next.players);
        setError(null);
      } catch (err) {
        if (cancelled || myGeneration !== generation) {
          return;
        }
        setError(
          err instanceof Error ? err.message : "Failed to refresh lobby."
        );
      }
    };

    refreshRef.current = refreshForLobby;

    try {
      const supabase = createBrowserSupabaseClient();
      void refreshForLobby();

      channel = supabase
        .channel(`lobby:${subscribedLobbyId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "lobby_players",
            filter: `lobby_id=eq.${subscribedLobbyId}`,
          },
          () => {
            if (!cancelled) {
              void refreshForLobby();
            }
          }
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "lobbies",
            filter: `id=eq.${subscribedLobbyId}`,
          },
          () => {
            if (!cancelled) {
              void refreshForLobby();
            }
          }
        )
        .subscribe((status) => {
          if (cancelled) {
            return;
          }
          setIsConnected(status === "SUBSCRIBED");
          if (status === "CHANNEL_ERROR") {
            setError("Realtime subscription failed.");
          }
        });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to connect to Realtime."
      );
      setIsConnected(false);
    }

    return () => {
      cancelled = true;
      generation += 1;
      refreshRef.current = async () => {};
      if (channel) {
        void createBrowserSupabaseClient().removeChannel(channel);
      }
    };
  }, [enabled, lobbyId]);

  const refresh = useCallback(async () => {
    await refreshRef.current();
  }, []);

  return { lobby, players, isConnected, error, refresh };
}
