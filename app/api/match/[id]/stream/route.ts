import { NextResponse } from "next/server";
import { tickMatchStreamForUser } from "@/lib/match-mutations";
import { withMatchAuth } from "@/lib/match-route";
import { clientIp, rateLimitResponse, takeRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export function POST(request: Request, { params }: Params) {
  const limited = takeRateLimit(
    `match-stream:${clientIp(request)}`,
    400,
    60_000
  );
  if (!limited.ok) {
    return Promise.resolve(rateLimitResponse(limited.retryAfterSec));
  }
  return withMatchAuth(request, async (userId) => {
    const { id } = await params;
    const match = await tickMatchStreamForUser({ userId, matchId: id });
    return NextResponse.json({ match });
  });
}
