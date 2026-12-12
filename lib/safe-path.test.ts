import { describe, expect, it } from "vitest";
import { isSafeRelativePath } from "@/lib/safe-path";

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
