import { NextResponse } from "next/server";
import {
  challengeBidForUser,
  raiseBidForUser,
  startProveForUser,
} from "@/lib/match-mutations";
import { withMatchAuth } from "@/lib/match-route";
import type { MatchPublic } from "@/lib/match-types";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };
type Body = { action?: "raise" | "challenge" | "prove" };

export function POST(request: Request, { params }: Params) {
  return withMatchAuth(request, async (userId) => {
    const { id } = await params;
    let body: Body = {};
    try {
      body = (await request.json()) as Body;
    } catch {
      body = {};
    }
    const action = body.action ?? "raise";
    let match: MatchPublic;
    if (action === "challenge") {
      match = await challengeBidForUser({ userId, matchId: id });
    } else if (action === "prove") {
      match = await startProveForUser({ userId, matchId: id });
    } else {
      match = await raiseBidForUser({ userId, matchId: id });
    }
    return NextResponse.json({ match });
  });
}
