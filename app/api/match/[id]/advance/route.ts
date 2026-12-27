import { NextResponse } from "next/server";
import { advanceMatchForUser } from "@/lib/match-mutations";
import { withMatchAuth } from "@/lib/match-route";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export function POST(request: Request, { params }: Params) {
  return withMatchAuth(request, async (userId) => {
    const { id } = await params;
    const match = await advanceMatchForUser({ userId, matchId: id });
    return NextResponse.json({ match });
  });
}
