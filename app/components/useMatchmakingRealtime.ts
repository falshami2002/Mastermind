"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";

type Options = {
  userId: string | null;
  enabled?: boolean;
  /** Fetch sanitized queue/lobby status via Next.js (never trust the WS payload). */
  onRefresh: () => void | Promise<void>;
};

/** Slow safety net if a Realtime wake is missed (same idea as live match boards). */
const FALLBACK_POLL_MS = 12_000;

/**
 * Wake when this user's matchmaking_queue row is deleted (matched or cancelled).
 * Client then calls GET /api/matchmaking/status — no 1.2s chatter while waiting.
 */
export function useMatchmakingRealtime({
  userId,
  enabled = true,
  onRefresh,
}: Options) {
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onRefreshRef = useRef(onRefresh);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    if (!(enabled && userId)) {
      setIsConnected(false);
      return;
    }

    if (!isSupabaseConfigured()) {
      setError("Supabase is not configured.");
      setIsConnected(false);
      return;
    }

    const subscribedUserId = userId;
    let channel: RealtimeChannel | null = null;
    let cancelled = false;
    let fallbackId = 0;

    const wake = () => {
      if (!cancelled) {
        void onRefreshRef.current();
      }
    };

    try {
      void wake();

      const supabase = createBrowserSupabaseClient();
      channel = supabase
        .channel(`matchmaking:${subscribedUserId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "matchmaking_queue",
            filter: `user_id=eq.${subscribedUserId}`,
          },
          wake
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
            wake();
          }
        });

      fallbackId = window.setInterval(wake, FALLBACK_POLL_MS);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to connect to Realtime."
      );
      setIsConnected(false);
      fallbackId = window.setInterval(wake, FALLBACK_POLL_MS);
    }

    return () => {
      cancelled = true;
      if (fallbackId) {
        window.clearInterval(fallbackId);
      }
      if (channel) {
        void createBrowserSupabaseClient().removeChannel(channel);
      }
    };
  }, [enabled, userId]);

  const refresh = useCallback(async () => {
    await onRefreshRef.current();
  }, []);

  return { isConnected, error, refresh };
}
