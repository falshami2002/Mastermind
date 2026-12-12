import type { User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import {
  getSupabaseServiceRoleKey,
  supabaseConfigErrorMessage,
} from "@/lib/supabase/env";
import { createServerAuthClient } from "@/lib/supabase/server";

type AuthOk = {
  ok: true;
  user: User;
};

type AuthFail = {
  ok: false;
  response: NextResponse;
};

/**
 * Require a cookie Auth session for lobby mutations.
 * Mutations themselves use the service-role client (authorization in Next.js).
 */
export async function requireAuthUser(): Promise<AuthOk | AuthFail> {
  if (!getSupabaseServiceRoleKey()) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: `${supabaseConfigErrorMessage()} Also set SUPABASE_SERVICE_ROLE_KEY for lobby mutations.`,
        },
        { status: 503 }
      ),
    };
  }

  const supabase = await createServerAuthClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Sign in required to manage lobbies." },
        { status: 401 }
      ),
    };
  }

  return { ok: true, user };
}
