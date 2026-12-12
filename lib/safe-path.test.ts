import { describe, expect, it } from "vitest";

/** Minimal guard used by auth redirects — keep in sync with app helpers if extracted. */
function isSafeRelativePath(path: string) {
  return path.startsWith("/") && !path.startsWith("//") && !path.includes("\\");
}

describe("isSafeRelativePath", () => {
  it("allows relative app paths", () => {
    expect(isSafeRelativePath("/dashboard")).toBe(true);
    expect(isSafeRelativePath("/login?next=/x")).toBe(true);
  });

  it("rejects open redirects", () => {
    expect(isSafeRelativePath("//evil.example")).toBe(false);
    expect(isSafeRelativePath("https://evil.example")).toBe(false);
  });
});
