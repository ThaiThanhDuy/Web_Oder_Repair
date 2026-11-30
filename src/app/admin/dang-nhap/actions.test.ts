import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOGIN_INITIAL_STATE } from "@/lib/admin";
import { startAdminSession } from "@/server/admin/auth";
import { loginGate, loginLimiters, processLogin } from "@/server/admin/login";
import { loginAction } from "./actions";

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
}));
vi.mock("@/server/env", () => ({
  getServerEnv: () => ({ TRUSTED_PROXY_HOPS: 0 }),
}));
vi.mock("@/server/admin/auth", () => ({ startAdminSession: vi.fn() }));
vi.mock("@/server/admin/config", () => ({
  getAdminConfig: () => ({ configured: false }),
}));
vi.mock("@/server/admin/login", () => ({
  loginGate: {},
  loginLimiters: {},
  processLogin: vi.fn(),
}));

function form(username: string): FormData {
  const fd = new FormData();
  fd.set("username", username);
  fd.set("password", "not-a-real-password");
  return fd;
}

describe("loginAction", () => {
  const log = vi.spyOn(console, "error");

  beforeEach(() => {
    vi.clearAllMocks();
    log.mockImplementation(() => {});
  });
  afterEach(() => log.mockReset());

  it("starts a session, then redirects to /admin", async () => {
    vi.mocked(processLogin).mockResolvedValue({ ok: true, token: "new-token" });

    await expect(
      loginAction(LOGIN_INITIAL_STATE, form("owner")),
    ).rejects.toThrow("redirect:/admin");

    expect(startAdminSession).toHaveBeenCalledExactlyOnceWith("new-token");
    expect(processLogin).toHaveBeenCalledWith(
      expect.any(FormData),
      expect.objectContaining({ clientIp: null }),
      expect.objectContaining({ limiters: loginLimiters, gate: loginGate }),
    );
    expect(log).not.toHaveBeenCalled();
  });

  it("returns a refused login's state without a session", async () => {
    const state = { status: "invalid_credentials", username: "owner" } as const;
    vi.mocked(processLogin).mockResolvedValue({ ok: false, state });

    await expect(
      loginAction(LOGIN_INITIAL_STATE, form("owner")),
    ).resolves.toEqual(state);

    expect(startAdminSession).not.toHaveBeenCalled();
  });

  it("maps errors to server_error and logs a fixed line only", async () => {
    vi.mocked(processLogin).mockResolvedValue({ ok: true, token: "new-token" });
    vi.mocked(startAdminSession).mockRejectedValueOnce(new Error("secret"));

    await expect(
      loginAction(LOGIN_INITIAL_STATE, form(`  ${"a".repeat(80)}  `)),
    ).resolves.toEqual({ status: "server_error", username: "a".repeat(64) });

    expect(log.mock.calls).toEqual([["admin: login failed (server error)"]]);
  });
});
