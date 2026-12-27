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

/** Rare safety net. Live roster updates come from Realtime broadcast. */
const FALLBACK_POLL_MS = 30_000;

/**
 * Lobby wakes use Realtime broadcast, then refresh through GET /api/lobby/:code.
 * We do not subscribe to lobby_players postgres_changes: those WAL rows still
 * carry client_id / user_id.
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
  const channelRef = useRef<RealtimeChannel | null>(null);

  const sendLobbyRefresh = useCallback((channel: RealtimeChannel | null) => {
    if (!channel) {
      return;
    }
    void channel.send({
      type: "broadcast",
      event: "lobby_refresh",
      payload: { at: Date.now() },
    });
  }, []);

  useEffect(() => {
    setLobby(initialLobby);
    setPlayers(initialLobby?.players ?? []);
  }, [initialLobby]);

  const notifyLobby = useCallback(() => {
    sendLobbyRefresh(channelRef.current);
  }, [sendLobbyRefresh]);

  useEffect(() => {
    if (!(enabled && lobbyId && lobbyCode)) {
      refreshRef.current = async () => {};
      channelRef.current = null;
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
    let fallbackId = 0;
    let cleanupVisible = () => {};

    const refreshForLobby = async () => {
      if (cancelled || document.visibilityState === "hidden") {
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
        .channel(`lobby:${subscribedLobbyId}`, {
          config: { broadcast: { self: false } },
        })
        .on("broadcast", { event: "lobby_refresh" }, () => {
          if (!cancelled) {
            void refreshForLobby();
          }
        })
        .subscribe((status) => {
          if (cancelled) {
            return;
          }
          setIsConnected(status === "SUBSCRIBED");
          if (status === "CHANNEL_ERROR") {
            setError("Realtime subscription failed.");
          } else if (status === "SUBSCRIBED") {
            setError(null);
            void refreshForLobby();
            // Joiner is not subscribed until this render; announce the seat now.
            sendLobbyRefresh(channel);
          }
        });
      channelRef.current = channel;
      fallbackId = window.setInterval(() => {
        void refreshForLobby();
      }, FALLBACK_POLL_MS);
      const onVisible = () => {
        if (document.visibilityState === "visible") {
          void refreshForLobby();
        }
      };
      document.addEventListener("visibilitychange", onVisible);
      cleanupVisible = () => {
        document.removeEventListener("visibilitychange", onVisible);
      };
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
      channelRef.current = null;
      if (fallbackId) {
        window.clearInterval(fallbackId);
      }
      cleanupVisible();
      if (channel) {
        void createBrowserSupabaseClient().removeChannel(channel);
      }
    };
  }, [enabled, lobbyCode, lobbyId, sendLobbyRefresh]);

  const refresh = useCallback(async () => {
    await refreshRef.current();
  }, []);

  return { lobby, players, isConnected, error, refresh, notifyLobby };
}
