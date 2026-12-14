import { NextResponse } from "next/server";
import { getActiveMatchForLobby } from "@/lib/match-mutations";
import { withMatchAuth } from "@/lib/match-route";

export const runtime = "nodejs";

type Params = { params: Promise<{ lobbyId: string }> };

export function GET(_request: Request, { params }: Params) {
  return withMatchAuth(async (userId) => {
    const { lobbyId } = await params;
    const match = await getActiveMatchForLobby(userId, lobbyId);
    return NextResponse.json({ match });
  });
}
