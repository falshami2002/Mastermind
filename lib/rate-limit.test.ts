import { describe, expect, it } from "vitest";
import { takeRateLimit } from "@/lib/rate-limit";

describe("takeRateLimit", () => {
  it("blocks after the window limit", () => {
    const key = `test-${Date.now()}`;
    expect(takeRateLimit(key, 2, 60_000).ok).toBe(true);
    expect(takeRateLimit(key, 2, 60_000).ok).toBe(true);
    const blocked = takeRateLimit(key, 2, 60_000);
    expect(blocked.ok).toBe(false);
  });
});
