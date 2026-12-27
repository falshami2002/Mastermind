import { NextResponse } from "next/server";
import { submitAnswerForUser } from "@/lib/match-mutations";
import { withMatchAuth } from "@/lib/match-route";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };
type Body = { answer?: string };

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
    const answer = body.answer?.trim() ?? "";
    if (answer.length < 1) {
      return NextResponse.json(
        { error: "answer is required." },
        { status: 400 }
      );
    }
    const match = await submitAnswerForUser({ userId, matchId: id, answer });
    return NextResponse.json({ match });
  });
}
