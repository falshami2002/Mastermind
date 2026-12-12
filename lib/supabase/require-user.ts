import type { SupabaseClient, User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { createServerAuthClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";

type AuthOk = {
  ok: true;
  supabase: SupabaseClient<Database>;
  user: User;
};

type AuthFail = {
  ok: false;
  response: NextResponse;
};

/** Require a cookie Auth session; returns the user-scoped Supabase client. */
export async function requireAuthUser(): Promise<AuthOk | AuthFail> {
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

  return { ok: true, supabase, user };
}
