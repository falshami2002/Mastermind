"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState } from "react";
import { getLobby } from "@/lib/lobby-api";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { LobbyPlayer, LobbyWithPlayers } from "@/lib/supabase/types";

type Options = {
  lobbyId: string | null;
  /** Public lobby code — refresh goes through Next.js (service role), not browser Data API. */
  lobbyCode: string | null;
  enabled?: boolean;
  initialLobby?: LobbyWithPlayers | null;
};

/**
 * Subscribes to lobby changes via Realtime, then refreshes through GET /api/lobby/:code.
 * Avoids browser PostgREST `.from()` so live updates still work when client Data API
 * access is locked down (server service-role reads remain required).
 */
export function useLobbyRealtime({
  lobbyId,
  lobbyCode,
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
    if (!(enabled && lobbyId && lobbyCode)) {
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
    const subscribedCode = lobbyCode;
    let channel: RealtimeChannel | null = null;
    let cancelled = false;
    let generation = 0;

    const refreshForLobby = async () => {
      if (cancelled) {
        return;
      }
      const myGeneration = ++generation;

      try {
        const next = await getLobby(subscribedCode);
        if (cancelled || myGeneration !== generation) {
          return;
        }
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
      void refreshForLobby();

      const supabase = createBrowserSupabaseClient();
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
  }, [enabled, lobbyCode, lobbyId]);

  const refresh = useCallback(async () => {
    await refreshRef.current();
  }, []);

  return { lobby, players, isConnected, error, refresh };
}
