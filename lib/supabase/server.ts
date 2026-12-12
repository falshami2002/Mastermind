import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import {
  getSupabaseAnonKey,
  getSupabaseServiceRoleKey,
  getSupabaseUrl,
  isSupabaseConfigured,
  supabaseConfigErrorMessage,
} from "./env";
import type { Database } from "./types";

/**
 * Server-only client for public reads and lobby mutations.
 * Prefers service role (required for writes past RLS); otherwise anon key.
 */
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

/** Cookie-backed server client for reading the signed-in Auth user. */
export async function createServerAuthClient(): Promise<
  SupabaseClient<Database>
> {
  if (!isSupabaseConfigured()) {
    throw new Error(supabaseConfigErrorMessage());
  }

  const cookieStore = await cookies();

  return createServerClient<Database>(
    getSupabaseUrl()!,
    getSupabaseAnonKey()!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Called from a Server Component — middleware refreshes sessions.
          }
        },
      },
    }
  );
}
