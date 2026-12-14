import { NextResponse } from "next/server";
import { MatchMutationError } from "@/lib/match-mutations";
import {
  isSupabaseConfigured,
  supabaseConfigErrorMessage,
} from "@/lib/supabase/env";
import { requireAuthUser } from "@/lib/supabase/require-user";

export async function withMatchAuth(
  handler: (userId: string) => Promise<NextResponse>
): Promise<NextResponse> {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: supabaseConfigErrorMessage() },
      { status: 503 }
    );
  }

  const auth = await requireAuthUser();
  if (!auth.ok) {
    return auth.response;
  }

  try {
    return await handler(auth.user.id);
  } catch (error) {
    if (error instanceof MatchMutationError) {
      return NextResponse.json(
        { error: error.message, match: error.match },
        { status: error.status }
      );
    }
    const message =
      error instanceof Error ? error.message : "Match request failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
