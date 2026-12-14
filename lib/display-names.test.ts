import { describe, expect, it } from "vitest";
import {
  ensureDisplayName,
  generateGuestDisplayName,
  isGuestDisplayName,
} from "@/lib/display-names";

const GUEST_NAME_RE = /^Guest\d{4}$/u;

describe("display names", () => {
  it("generates Guest#### names", () => {
    expect(generateGuestDisplayName(() => 0)).toBe("Guest1000");
    expect(generateGuestDisplayName(() => 0.9999)).toMatch(GUEST_NAME_RE);
    expect(isGuestDisplayName("Guest4821")).toBe(true);
    expect(isGuestDisplayName("Alex")).toBe(false);
  });

  it("keeps chosen names and fills blanks with Guest####", () => {
    expect(ensureDisplayName("  Firas ")).toBe("Firas");
    expect(ensureDisplayName("")).toMatch(GUEST_NAME_RE);
    expect(ensureDisplayName(" x ")).toMatch(GUEST_NAME_RE);
  });
});
