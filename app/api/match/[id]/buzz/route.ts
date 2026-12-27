import { NextResponse } from "next/server";
import { buzzForUser } from "@/lib/match-mutations";
import { withMatchAuth } from "@/lib/match-route";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };
type Body = { expectedVersion?: number };

export function POST(request: Request, { params }: Params) {
  return withMatchAuth(request, async (userId) => {
    const { id } = await params;
    let body: Body;
    try {
      body = (await request.json()) as Body;
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON body." },
        { status: 400 }
      );
    }
    const expectedVersion = Number(body.expectedVersion);
    if (!Number.isFinite(expectedVersion)) {
      return NextResponse.json(
        { error: "expectedVersion is required." },
        { status: 400 }
      );
    }
    const match = await buzzForUser({
      userId,
      matchId: id,
      expectedVersion,
    });
    return NextResponse.json({ match });
  });
}
