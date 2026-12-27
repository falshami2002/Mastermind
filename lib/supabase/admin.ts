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

/**
 * Service-role client for server code that cannot use Next.js cookies,
 * including the Netlify Buzzer stream function.
 */
export function createServiceSupabaseClient(): SupabaseClient<Database> {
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
