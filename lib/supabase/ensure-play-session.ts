import type { User } from "@supabase/supabase-js";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";

/**
 * Ensure there is an Auth user for play. Guests get an anonymous session
 * (requires Anonymous sign-ins enabled in the Supabase project).
 */
export async function ensurePlaySession(): Promise<User> {
  if (!isSupabaseConfigured()) {
    throw new Error("Supabase is not configured.");
  }

  const supabase = createBrowserSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) {
    return user;
  }

  const { data, error } = await supabase.auth.signInAnonymously();
  if (error || !data.user) {
    throw new Error(
      error?.message ||
        "Could not start as guest. Enable Anonymous sign-ins in Supabase Auth settings."
    );
  }
  return data.user;
}
