import { NextResponse } from "next/server";
import { MatchMutationError } from "@/lib/match-mutations";
import { requestSiteOrigin, runWithRequestOrigin } from "@/lib/request-origin";
import {
  isSupabaseConfigured,
  supabaseConfigErrorMessage,
} from "@/lib/supabase/env";
import { requireAuthUser } from "@/lib/supabase/require-user";

export async function withMatchAuth(
  request: Request,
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

  const origin = requestSiteOrigin(request);
  const run = async () => {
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
  };

  if (origin) {
    return await runWithRequestOrigin(origin, run);
  }
  return await run();
}
