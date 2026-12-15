import { createBrowserSupabaseClient } from "@/lib/supabase/client";

/**
 * Start or reuse a browser Auth session without email/password.
 * Requires auth.enable_anonymous_sign_ins on the Supabase project.
 */
export async function signInAnonymously(): Promise<void> {
  const supabase = createBrowserSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) {
    return;
  }

  const { error } = await supabase.auth.signInAnonymously();
  if (error) {
    throw error;
  }
}
