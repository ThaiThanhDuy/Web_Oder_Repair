// The session check lives in endAdminSession(): see auth.test.ts, and
// auth-boundary.test.ts for these actions against the real auth module.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { redirect } from "next/navigation";
import { endAdminSession } from "@/server/admin/auth";
import { logoutAction, logoutAllAction } from "./actions";

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/server/admin/auth", () => ({ endAdminSession: vi.fn() }));

describe.each([
  ["logoutAction", logoutAction, "current"],
  ["logoutAllAction", logoutAllAction, "all"],
] as const)("%s", (_name, action, scope) => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it(`ends the ${scope} session scope, then redirects`, async () => {
    await action();

    expect(endAdminSession).toHaveBeenCalledExactlyOnceWith(scope);
    expect(endAdminSession).toHaveBeenCalledBefore(vi.mocked(redirect));
    expect(redirect).toHaveBeenCalledExactlyOnceWith("/admin/dang-nhap");
  });

  it("does not claim a logout that failed", async () => {
    vi.mocked(endAdminSession).mockRejectedValue(
      new Error("admin: deleteSession failed"),
    );

    await expect(action()).rejects.toThrow("admin: deleteSession failed");

    expect(redirect).not.toHaveBeenCalled();
  });
});
