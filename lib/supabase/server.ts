import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@supabase/supabase-js";
import {
  getSupabaseAnonKey,
  getSupabaseServiceRoleKey,
  getSupabaseUrl,
  isSupabaseConfigured,
  supabaseConfigErrorMessage,
} from "./env";
import type { Database } from "./types";

/** Server-only client. Prefers service role when set; otherwise anon key. */
export function createServerSupabaseClient(): SupabaseClient<Database> {
  if (!isSupabaseConfigured()) {
    throw new Error(supabaseConfigErrorMessage());
  }

  const key = getSupabaseServiceRoleKey() || getSupabaseAnonKey()!;

  return createClient<Database>(getSupabaseUrl()!, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
