import { NextResponse } from "next/server";
import { resolveTimeoutForUser } from "@/lib/match-mutations";
import { withMatchAuth } from "@/lib/match-route";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export function POST(request: Request, { params }: Params) {
  return withMatchAuth(request, async (userId) => {
    const { id } = await params;
    const match = await resolveTimeoutForUser({ userId, matchId: id });
    return NextResponse.json({ match });
  });
}
