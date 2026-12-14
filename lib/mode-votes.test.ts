import { describe, expect, it } from "vitest";
import {
  buildQueuedModes,
  nextQueuedMode,
  seriesLabel,
  seriesScoresTied,
} from "@/lib/mode-votes";

const COMPLETE_RE = /complete/iu;
const SUDDEN_DEATH_RE = /sudden death/iu;

const players = [
  { id: "p-host", joined_at: "2026-01-01T00:00:00.000Z" },
  { id: "p-guest", joined_at: "2026-01-01T00:01:00.000Z" },
];

describe("buildQueuedModes", () => {
  it("returns null until both seats have valid votes", () => {
    expect(buildQueuedModes(players, {})).toBeNull();
    expect(buildQueuedModes(players, { "p-host": "buzzer" })).toBeNull();
    expect(
      buildQueuedModes(players, { "p-host": "buzzer", "p-guest": "nope" })
    ).toBeNull();
  });

  it("orders modes by join time", () => {
    expect(
      buildQueuedModes(players, {
        "p-guest": "lies",
        "p-host": "buzzer",
      })
    ).toEqual(["buzzer", "lies"]);
  });
});

describe("nextQueuedMode", () => {
  it("picks the next unstarted mode", () => {
    expect(nextQueuedMode(["buzzer", "lies"], 0)).toBe("buzzer");
    expect(nextQueuedMode(["buzzer", "lies"], 1)).toBe("lies");
    expect(nextQueuedMode(["buzzer", "lies"], 2)).toBeNull();
  });

  it("forces buzzer for sudden death", () => {
    expect(nextQueuedMode(["buzzer", "lies"], 2, true)).toBe("buzzer");
  });
});

describe("seriesScoresTied", () => {
  it("compares cumulative series points", () => {
    expect(
      seriesScoresTied({ "p-host": 3, "p-guest": 3 }, ["p-host", "p-guest"])
    ).toBe(true);
    expect(
      seriesScoresTied({ "p-host": 4, "p-guest": 3 }, ["p-host", "p-guest"])
    ).toBe(false);
    expect(seriesScoresTied({}, ["p-host", "p-guest"])).toBe(true);
  });
});

describe("seriesLabel", () => {
  it("describes the two-mode series and sudden death", () => {
    expect(
      seriesLabel({ queuedModes: ["buzzer", "lies"], seriesIndex: 0 })
    ).toContain("Buzzer");
    expect(
      seriesLabel({ queuedModes: ["buzzer", "lies"], seriesIndex: 1 })
    ).toContain("Lies");
    expect(
      seriesLabel({ queuedModes: ["buzzer", "lies"], seriesIndex: 2 })
    ).toMatch(COMPLETE_RE);
    expect(
      seriesLabel({
        queuedModes: ["buzzer", "lies"],
        seriesIndex: 2,
        needsSuddenDeath: true,
      })
    ).toMatch(SUDDEN_DEATH_RE);
  });
});
