import { describe, expect, it } from "vitest";
import { msUntilNextBuzzerWord } from "@/lib/buzzer-stream";

describe("msUntilNextBuzzerWord", () => {
  const started = "2026-01-01T00:00:00.000Z";
  const startedMs = Date.parse(started);

  it("waits until the next 500ms boundary", () => {
    expect(msUntilNextBuzzerWord(started, 4, startedMs)).toBe(500);
    expect(msUntilNextBuzzerWord(started, 4, startedMs + 500)).toBe(500);
    expect(msUntilNextBuzzerWord(started, 4, startedMs + 750)).toBe(250);
  });

  it("returns null after the last word is visible", () => {
    expect(msUntilNextBuzzerWord(started, 4, startedMs + 1500)).toBeNull();
    expect(msUntilNextBuzzerWord(started, 1, startedMs)).toBeNull();
  });
});
