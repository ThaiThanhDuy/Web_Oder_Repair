import { beforeEach, describe, expect, it, vi } from "vitest";
import { redirect } from "next/navigation";
import { endAdminSession, requireAdmin } from "@/server/admin/auth";
import { logoutAction, logoutAllAction } from "./actions";

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/server/admin/auth", () => ({
  requireAdmin: vi.fn(),
  endAdminSession: vi.fn(),
}));

describe.each([
  ["logoutAction", logoutAction, "current"],
  ["logoutAllAction", logoutAllAction, "all"],
] as const)("%s", (_name, action, scope) => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it(`ends the ${scope} session scope, then redirects`, async () => {
    await action();

    expect(requireAdmin).toHaveBeenCalledBefore(vi.mocked(endAdminSession));
    expect(endAdminSession).toHaveBeenCalledExactlyOnceWith(scope);
    expect(redirect).toHaveBeenCalledExactlyOnceWith("/admin/dang-nhap");
  });

  it("ends nothing without a session", async () => {
    vi.mocked(requireAdmin).mockRejectedValue(new Error("redirect:login"));

    await expect(action()).rejects.toThrow("redirect:login");

    expect(endAdminSession).not.toHaveBeenCalled();
  });
});
