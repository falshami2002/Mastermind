import type { User } from "@supabase/supabase-js";

/**
 * Preferred Auth display name only (metadata). Does not use the email local
 * part — blank stays blank so we can assign Guest#### instead.
 */
export function displayNameFromUser(user: User | null | undefined): string {
  if (!user) {
    return "";
  }
  const meta = user.user_metadata;
  const displayName =
    typeof meta.display_name === "string" ? meta.display_name : "";
  const username = typeof meta.username === "string" ? meta.username : "";
  return (displayName || username).trim();
}
