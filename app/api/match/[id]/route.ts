import { NextResponse } from "next/server";
import { getMatchForUser } from "@/lib/match-mutations";
import { withMatchAuth } from "@/lib/match-route";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export function GET(request: Request, { params }: Params) {
  return withMatchAuth(request, async (userId) => {
    const { id } = await params;
    const match = await getMatchForUser(userId, id);
    return NextResponse.json({ match });
  });
}
