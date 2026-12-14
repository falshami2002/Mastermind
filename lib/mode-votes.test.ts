import { describe, expect, it } from "vitest";
import {
  buildQueuedModes,
  nextQueuedMode,
  parseSeriesModes,
  seriesLabel,
  seriesScoresTied,
  togglePlaylistMode,
} from "@/lib/mode-votes";

const COMPLETE_RE = /complete/iu;
const SUDDEN_DEATH_RE = /sudden death.*scores/iu;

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

describe("parseSeriesModes / nextQueuedMode", () => {
  it("supports N-length playlists", () => {
    expect(parseSeriesModes(["buzzer", "lies", "career-paths"])).toEqual([
      "buzzer",
      "lies",
      "career-paths",
    ]);
    expect(nextQueuedMode(["buzzer", "lies", "career-paths"], 2)).toBe(
      "career-paths"
    );
    expect(nextQueuedMode(["buzzer", "lies", "career-paths"], 3)).toBeNull();
  });

  it("forces buzzer for sudden death", () => {
    expect(nextQueuedMode(["buzzer", "lies"], 2, true)).toBe("buzzer");
  });
});

describe("togglePlaylistMode", () => {
  it("adds and removes modes in pick order", () => {
    expect(togglePlaylistMode([], "lies")).toEqual(["lies"]);
    expect(togglePlaylistMode(["lies", "buzzer"], "lies")).toEqual(["buzzer"]);
    expect(togglePlaylistMode(["lies"], "buzzer")).toEqual(["lies", "buzzer"]);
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
  it("describes playlists and sudden death", () => {
    expect(
      seriesLabel({
        queuedModes: ["buzzer", "lies", "career-paths"],
        seriesIndex: 0,
      })
    ).toContain("Career Paths");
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
