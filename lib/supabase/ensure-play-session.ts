import type { User } from "@supabase/supabase-js";
import { notifyAuthLocalSync } from "@/lib/supabase/auth-local-sync";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import {
  CaptchaRequiredError,
  isHcaptchaConfigured,
} from "@/lib/supabase/hcaptcha";

/**
 * Ensure there is an Auth user for play. Guests get an anonymous session
 * (requires Anonymous sign-ins enabled in the Supabase project).
 *
 * Prefer an existing local session before signing in anonymously. When a
 * local session is already present, notify auth hooks to re-read it instead
 * of calling setSession (which can fail closed on transient Auth errors).
 *
 * When hosted Auth CAPTCHA is on, pass `captchaToken` from hCaptcha for the
 * anonymous sign-in path.
 */
export async function ensurePlaySession(captchaToken?: string): Promise<User> {
  if (!isSupabaseConfigured()) {
    throw new Error("Supabase is not configured.");
  }

  const supabase = createBrowserSupabaseClient();

  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (session?.user) {
    notifyAuthLocalSync();
    return session.user;
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (user) {
    notifyAuthLocalSync();
    return user;
  }
  // Network / auth API failures with no local session: do not invent a guest
  // on top of a broken lookup — surface the error instead.
  if (userError && !isMissingSessionError(userError.message)) {
    throw new Error(userError.message);
  }

  if (isHcaptchaConfigured() && !captchaToken) {
    throw new CaptchaRequiredError("Complete the captcha to play as guest.");
  }

  const { data, error } = await supabase.auth.signInAnonymously(
    captchaToken ? { options: { captchaToken } } : undefined
  );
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
