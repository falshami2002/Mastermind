"use client";

import type { User } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { displayNameFromUser } from "@/lib/supabase/display-name";
import { isSupabaseConfigured } from "@/lib/supabase/env";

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

    // Hydrate from local session first so a flaky getUser() cannot clear a
    // valid login or leave the UI stuck waiting for an auth event.
    void supabase.auth.getSession().then(({ data }) => {
      if (cancelled) {
        return;
      }
      setUser(data.session?.user ?? null);
      setLoading(false);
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

  const isAnonymous = Boolean(user?.is_anonymous);

  return {
    user,
    loading,
    displayName: displayNameFromUser(user),
    isAnonymous,
    /** Permanent account (not anonymous guest). */
    hasAccount: Boolean(user && !user.is_anonymous),
    /** Can call play APIs (signed-in or anonymous guest). */
    canPlay: Boolean(user),
  };
}
