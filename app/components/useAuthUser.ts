"use client";

import type { User } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export function displayNameFromUser(user: User | null): string {
  if (!user) {
    return "";
  }
  const meta = user.user_metadata;
  const displayName =
    typeof meta.display_name === "string" ? meta.display_name : "";
  const username = typeof meta.username === "string" ? meta.username : "";
  const fromMeta = displayName || username;
  if (fromMeta.trim()) {
    return fromMeta.trim();
  }
  const email = user.email ?? "";
  return email.split("@")[0] || "";
}

export function useAuthUser() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setUser(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const supabase = createBrowserSupabaseClient();

    void supabase.auth.getUser().then(({ data }) => {
      if (!cancelled) {
        setUser(data.user);
        setLoading(false);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!cancelled) {
        setUser(session?.user ?? null);
        setLoading(false);
      }
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);

  return { user, loading, displayName: displayNameFromUser(user) };
}
