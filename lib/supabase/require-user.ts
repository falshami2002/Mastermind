import type { User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { getSupabaseServiceRoleKey } from "@/lib/supabase/env";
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
          error:
            "SUPABASE_SERVICE_ROLE_KEY is required for lobby mutations. Add it to .env.local from Supabase → Project Settings → API.",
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
