import { NextResponse } from "next/server";
import { openAnswerTurnForUser } from "@/lib/match-mutations";
import { withMatchAuth } from "@/lib/match-route";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };
type Body = { targetPlayerId?: string };

export function POST(request: Request, { params }: Params) {
  return withMatchAuth(request, async (userId) => {
    const { id } = await params;
    let body: Body = {};
    try {
      body = (await request.json()) as Body;
    } catch {
      body = {};
    }
    const match = await openAnswerTurnForUser({
      userId,
      matchId: id,
      targetPlayerId: body.targetPlayerId,
    });
    return NextResponse.json({ match });
  });
}
