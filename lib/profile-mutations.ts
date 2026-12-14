import { mapRpcError } from "@/lib/supabase/rpc";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export class ProfileMutationError extends Error {
  status: number;

  constructor(message: string, status: number, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "ProfileMutationError";
    this.status = status;
  }
}

/** Raw `get_player_stats` JSON (snake_case). Parse with `parsePlayerStatsPayload`. */
export async function getPlayerStatsPayloadForUser(
  userId: string
): Promise<unknown> {
  const { data, error } = await createServerSupabaseClient().rpc(
    "get_player_stats",
    { p_user_id: userId }
  );
  if (error) {
    const mapped = mapRpcError(error);
    throw new ProfileMutationError(mapped.message, mapped.status);
  }
  return data;
}
