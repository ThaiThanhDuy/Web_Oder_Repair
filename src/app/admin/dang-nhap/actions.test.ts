import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOGIN_INITIAL_STATE } from "@/lib/admin";
import { startAdminSession } from "@/server/admin/auth";
import {
  loginGate,
  loginLimiters,
  processLogin,
} from "@/server/admin/staff-login";
import { loginAction } from "./actions";

const { setCookie } = vi.hoisted(() => ({ setCookie: vi.fn() }));

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined, set: setCookie }),
}));
vi.mock("@/server/admin/accounts-repo", () => ({ findLoginAccount: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
}));
vi.mock("@/server/env", () => ({
  getServerEnv: () => ({
    TRUSTED_PROXY_HOPS: 0,
    FORM_TOKEN_SECRET: "s".repeat(40),
  }),
}));
vi.mock("@/server/admin/auth", () => ({ startAdminSession: vi.fn() }));
vi.mock("@/server/admin/config", () => ({ adminAvailable: () => true }));
vi.mock("@/server/admin/staff-login", () => ({
  loginGate: {},
  loginLimiters: {},
  processLogin: vi.fn(),
  verifyStoredPassword: vi.fn(),
}));

const OK = {
  ok: true,
  token: "new-token",
  accountId: "acc-1",
  username: "owner",
} as const;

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
    vi.mocked(processLogin).mockResolvedValue(OK);

    await expect(
      loginAction(LOGIN_INITIAL_STATE, form("owner")),
    ).rejects.toThrow("redirect:/admin");

    expect(startAdminSession).toHaveBeenCalledExactlyOnceWith(
      "acc-1",
      "new-token",
    );
    expect(setCookie).toHaveBeenCalledExactlyOnceWith(
      "staff_device",
      expect.stringMatching(/^v1\.\d{10}\./),
      expect.objectContaining({ httpOnly: true, sameSite: "strict" }),
    );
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
    expect(setCookie).not.toHaveBeenCalled();
  });

  it("maps errors to server_error and logs a fixed line only", async () => {
    vi.mocked(processLogin).mockResolvedValue(OK);
    vi.mocked(startAdminSession).mockRejectedValueOnce(new Error("secret"));

    await expect(
      loginAction(LOGIN_INITIAL_STATE, form(`  ${"a".repeat(80)}  `)),
    ).resolves.toEqual({ status: "server_error", username: "a".repeat(64) });

    expect(log.mock.calls).toEqual([["admin: login failed (server error)"]]);
  });
});
