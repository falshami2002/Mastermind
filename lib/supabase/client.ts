import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@supabase/supabase-js";
import {
  getSupabaseAnonKey,
  getSupabaseUrl,
  isSupabaseConfigured,
  supabaseConfigErrorMessage,
} from "./env";
import type { Database } from "./types";

let browserClient: SupabaseClient<Database> | null = null;

/** Browser / client-component Supabase client (anon key). */
export function createBrowserSupabaseClient(): SupabaseClient<Database> {
  if (!isSupabaseConfigured()) {
    throw new Error(supabaseConfigErrorMessage());
  }

  if (browserClient) {
    return browserClient;
  }

  browserClient = createClient<Database>(
    getSupabaseUrl()!,
    getSupabaseAnonKey()!,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    }
  );

  return browserClient;
}
