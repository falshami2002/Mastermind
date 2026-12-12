import { describe, expect, it } from "vitest";
import { mapRpcError, mapRpcResultPayload } from "@/lib/supabase/rpc";

describe("mapRpcError", () => {
  it("maps sign-in failures to 401", () => {
    expect(
      mapRpcError({ message: "Sign in required.", code: "42501" })
    ).toEqual({
      status: 401,
      message: "Sign in required.",
    });
  });

  it("maps not-found to 404", () => {
    expect(mapRpcError({ message: "Lobby not found.", code: "P0002" })).toEqual(
      {
        status: 404,
        message: "Lobby not found.",
      }
    );
  });
});

describe("mapRpcResultPayload", () => {
  it("passes through lobby payloads", () => {
    const lobby = { id: "1", code: "ABC123" };
    expect(mapRpcResultPayload(lobby)).toEqual({ ok: true, lobby });
  });

  it("maps jsonb error objects", () => {
    expect(
      mapRpcResultPayload({ error: "Lobby is full.", http_status: 409 })
    ).toEqual({
      ok: false,
      status: 409,
      message: "Lobby is full.",
    });
  });
});
