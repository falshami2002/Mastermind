import { NextResponse } from "next/server";
import {
  getPlayerStatsPayloadForUser,
  ProfileMutationError,
} from "@/lib/profile-mutations";
import {
  isSupabaseConfigured,
  supabaseConfigErrorMessage,
} from "@/lib/supabase/env";
import { requireAuthUser } from "@/lib/supabase/require-user";

export async function GET() {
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
    const stats = await getPlayerStatsPayloadForUser(auth.user.id);
    return NextResponse.json({ stats });
  } catch (error) {
    if (error instanceof ProfileMutationError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    const message =
      error instanceof Error ? error.message : "Failed to load profile stats.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
