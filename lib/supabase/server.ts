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
 * Server-only client for public reads / admin Data API.
 * Prefers service role when set; otherwise anon key. No user session.
 * Do not use for create/join/leave — those need auth.uid() via createServerAuthClient.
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

/** Cookie-backed server client: Auth session + RPCs that need auth.uid(). */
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
