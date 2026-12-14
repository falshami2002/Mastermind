import type { User } from "@supabase/supabase-js";

export function displayNameFromUser(user: User | null | undefined): string {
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
