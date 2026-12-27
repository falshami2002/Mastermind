"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";

type StreamRow = {
  question_index?: number;
  match_version?: number;
  visible_prompt?: string;
  visible_crests?: string[];
  stream_complete?: boolean;
  revealed?: number;
};

type Options = {
  matchId: string | null;
  enabled?: boolean;
  /** Called when a peer (or seat row) signals the board should refresh. */
  onRefresh: () => void | Promise<void>;
  /** Sanitized Buzzer/Career stream row from Realtime (no future words/clubs). */
  onStream?: (stream: StreamRow) => void;
};

/**
 * Live match wake channel.
 *
 * - Broadcast `match_refresh` after local actions so the opponent refetches
 *   via GET /api/match/:id (sanitized MatchPublic — never trusts WS payloads).
 * - postgres_changes on `match_players` covers leave/forfeit/score updates
 *   that happen without a client broadcast.
 * - postgres_changes on `match_live_stream` delivers the next visible Buzzer
 *   word or Career club. That table never stores future prompt text.
 *
 * We intentionally do NOT subscribe to `matches` postgres_changes: that row
 * still holds `answer_key` in the WAL and must not ride the websocket.
 */
export function useMatchRealtime({
  matchId,
  enabled = true,
  onRefresh,
  onStream,
}: Options) {
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onRefreshRef = useRef(onRefresh);
  const onStreamRef = useRef(onStream);
  const channelRef = useRef<RealtimeChannel | null>(null);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    onStreamRef.current = onStream;
  }, [onStream]);

  const notifyPeers = useCallback(() => {
    const channel = channelRef.current;
    if (!channel) {
      return;
    }
    void channel.send({
      type: "broadcast",
      event: "match_refresh",
      payload: { at: Date.now() },
    });
  }, []);

  useEffect(() => {
    if (!(enabled && matchId)) {
      channelRef.current = null;
      setIsConnected(false);
      return;
    }

    if (!isSupabaseConfigured()) {
      setError("Supabase is not configured.");
      setIsConnected(false);
      channelRef.current = null;
      return;
    }

    const subscribedMatchId = matchId;
    let channel: RealtimeChannel | null = null;
    let cancelled = false;

    const wake = () => {
      if (!cancelled) {
        void onRefreshRef.current();
      }
    };

    try {
      const supabase = createBrowserSupabaseClient();
      channel = supabase
        .channel(`match:${subscribedMatchId}`, {
          config: { broadcast: { self: false } },
        })
        .on("broadcast", { event: "match_refresh" }, wake)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "match_players",
            filter: `match_id=eq.${subscribedMatchId}`,
          },
          wake
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "match_live_stream",
            filter: `match_id=eq.${subscribedMatchId}`,
          },
          (payload) => {
            const row = (payload.new ?? {}) as StreamRow;
            if (!cancelled) {
              onStreamRef.current?.(row);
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
          } else if (status === "SUBSCRIBED") {
            setError(null);
            // Catch updates that landed while the socket was connecting.
            wake();
          }
        });
      channelRef.current = channel;
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to connect to Realtime."
      );
      setIsConnected(false);
      channelRef.current = null;
    }

    return () => {
      cancelled = true;
      channelRef.current = null;
      if (channel) {
        void createBrowserSupabaseClient().removeChannel(channel);
      }
    };
  }, [enabled, matchId]);

  return { isConnected, error, notifyPeers };
}
