import { NextResponse } from "next/server";
import { isGameModeId } from "@/lib/game-modes";
import { startMatchForUser } from "@/lib/match-mutations";
import { withMatchAuth } from "@/lib/match-route";

export const runtime = "nodejs";

type Body = {
  lobbyId?: string;
  mode?: string;
};

export function POST(request: Request) {
  return withMatchAuth(request, async (userId) => {
    let body: Body;
    try {
      body = (await request.json()) as Body;
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON body." },
        { status: 400 }
      );
    }

    const lobbyId = body.lobbyId?.trim() ?? "";
    const mode = body.mode?.trim() ?? "";
    if (!lobbyId) {
      return NextResponse.json(
        { error: "lobbyId is required." },
        { status: 400 }
      );
    }
    if (mode && !isGameModeId(mode)) {
      return NextResponse.json(
        { error: "Unknown game mode." },
        { status: 400 }
      );
    }

    const match = await startMatchForUser({
      userId,
      lobbyId,
      ...(mode ? { mode } : {}),
    });
    return NextResponse.json({ match }, { status: 201 });
  });
}
