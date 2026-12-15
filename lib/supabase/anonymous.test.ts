import { beforeEach, describe, expect, it, vi } from "vitest";

const getUser = vi.fn();
const signInAnonymously = vi.fn();

vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabaseClient: () => ({
    auth: {
      getUser,
      signInAnonymously,
    },
  }),
}));

describe("signInAnonymously helper", () => {
  beforeEach(() => {
    getUser.mockReset();
    signInAnonymously.mockReset();
  });

  it("no-ops when a session already exists", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    const { signInAnonymously: ensure } = await import("./anonymous");
    await ensure();
    expect(signInAnonymously).not.toHaveBeenCalled();
  });

  it("calls Supabase anonymous sign-in when logged out", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    signInAnonymously.mockResolvedValue({ error: null });
    const { signInAnonymously: ensure } = await import("./anonymous");
    await ensure();
    expect(signInAnonymously).toHaveBeenCalledOnce();
  });

  it("surfaces Supabase errors", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    signInAnonymously.mockResolvedValue({
      error: new Error("Anonymous sign-ins are disabled"),
    });
    const { signInAnonymously: ensure } = await import("./anonymous");
    await expect(ensure()).rejects.toThrow(/disabled/i);
  });
});
