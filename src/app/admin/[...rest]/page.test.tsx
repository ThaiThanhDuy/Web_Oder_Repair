// The real notFound(); auth-boundary.test.ts covers strangers with real auth.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireAdmin } from "@/server/admin/auth";
import { TEST_SESSION } from "@/server/admin/auth.test-helpers";
import AdminUnknownPage, { dynamic } from "./page";

vi.mock("@/server/admin/auth", () => ({ requireAdmin: vi.fn() }));

describe("unmatched admin URL", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("is never prerendered", () => {
    expect(dynamic).toBe("force-dynamic");
  });

  it("is a 404 for the signed-in admin", async () => {
    vi.mocked(requireAdmin).mockResolvedValue(TEST_SESSION);

    await expect(AdminUnknownPage()).rejects.toMatchObject({
      digest: "NEXT_HTTP_ERROR_FALLBACK;404",
    });
    expect(requireAdmin).toHaveBeenCalledOnce();
  });

  it("checks the session before answering 404", async () => {
    vi.mocked(requireAdmin).mockRejectedValue(new Error("redirect:login"));

    await expect(AdminUnknownPage()).rejects.toThrow("redirect:login");
  });
});
