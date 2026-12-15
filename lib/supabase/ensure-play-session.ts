import type { User } from "@supabase/supabase-js";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";

/**
 * Ensure there is an Auth user for play. Guests get an anonymous session
 * (requires Anonymous sign-ins enabled in the Supabase project).
 *
 * Always prefer an existing local session before signing in anonymously so a
 * transient getUser() failure cannot wipe a still-valid email or guest login.
 */
export async function ensurePlaySession(): Promise<User> {
  if (!isSupabaseConfigured()) {
    throw new Error("Supabase is not configured.");
  }

  const supabase = createBrowserSupabaseClient();

  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (session?.user) {
    return session.user;
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (user) {
    return user;
  }
  // Network / auth API failures with no local session: do not invent a guest
  // on top of a broken lookup — surface the error instead.
  if (userError && !isMissingSessionError(userError.message)) {
    throw new Error(userError.message);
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

function isMissingSessionError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("auth session missing") ||
    lower.includes("session missing") ||
    lower.includes("not authenticated")
  );
}
