import { describe, expect, it } from "vitest";
import { buildLobbySharePath, buildLobbyShareUrl } from "@/lib/lobby-share";

describe("lobby-share", () => {
  it("builds a join deep-link path", () => {
    expect(buildLobbySharePath("abc123")).toBe(
      "/dashboard?mode=join&code=ABC123"
    );
  });

  it("builds an absolute share url", () => {
    expect(buildLobbyShareUrl("xy99zz", "https://play.example/")).toBe(
      "https://play.example/dashboard?mode=join&code=XY99ZZ"
    );
  });
});
