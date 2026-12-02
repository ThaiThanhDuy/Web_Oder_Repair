import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHANGE_PASSWORD_INITIAL_STATE } from "@/lib/admin";
import {
  changeOwnPassword,
  getActivePasswordHash,
} from "@/server/admin/accounts-repo";
import { requireAdmin } from "@/server/admin/auth";
import { TEST_SESSION } from "@/server/admin/auth.test-helpers";
import { hashAdminPassword } from "@/server/admin/password";
import { hashSessionToken } from "@/server/admin/session";
import {
  LOGIN_LIMITS,
  loginGate,
  loginLimiters,
  passwordChangeLimiter,
  verifyStoredPassword,
} from "@/server/admin/staff-login";
import { changePasswordAction } from "./actions";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/admin/auth", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/server/admin/accounts-repo", () => ({
  changeOwnPassword: vi.fn(),
  getActivePasswordHash: vi.fn(),
}));
vi.mock("@/server/admin/password", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/admin/password")>()),
  hashAdminPassword: vi.fn(),
}));
vi.mock("@/server/admin/staff-login", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/admin/staff-login")>()),
  verifyStoredPassword: vi.fn(),
}));

const jar = { set: vi.fn() };
const CURRENT = "old password 1";
const NEXT = "new password 2";

function form(overrides: Record<string, string> = {}): FormData {
  const fd = new FormData();
  const fields = { current: CURRENT, next: NEXT, repeat: NEXT, ...overrides };
  for (const [name, value] of Object.entries(fields)) fd.set(name, value);
  return fd;
}

const submit = (fd = form()) =>
  changePasswordAction(CHANGE_PASSWORD_INITIAL_STATE, fd);

const REDIRECT_TO_ADMIN = {
  digest: expect.stringMatching(/^NEXT_REDIRECT;[a-z]+;\/admin;/),
};

beforeEach(() => {
  vi.resetAllMocks();
  loginLimiters.account.reset();
  passwordChangeLimiter.reset();
  vi.mocked(requireAdmin).mockResolvedValue({
    ...TEST_SESSION,
    mustChangePassword: true,
  });
  vi.mocked(cookies).mockResolvedValue(
    jar as unknown as Awaited<ReturnType<typeof cookies>>,
  );
  vi.mocked(getActivePasswordHash).mockResolvedValue("stored-hash");
  vi.mocked(verifyStoredPassword).mockResolvedValue(true);
  vi.mocked(hashAdminPassword).mockResolvedValue("new-hash");
  vi.mocked(changeOwnPassword).mockResolvedValue(true);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("changePasswordAction", () => {
  it("lets a must-change account in, and checks the session first", async () => {
    await expect(submit()).rejects.toMatchObject(REDIRECT_TO_ADMIN);

    expect(requireAdmin).toHaveBeenCalledExactlyOnceWith({
      allowPasswordChange: true,
    });
    expect(requireAdmin).toHaveBeenCalledBefore(vi.mocked(changeOwnPassword));
  });

  it("does nothing without a session", async () => {
    vi.mocked(requireAdmin).mockRejectedValue(new Error("redirect:login"));

    await expect(submit()).rejects.toThrow("redirect:login");

    expect(getActivePasswordHash).not.toHaveBeenCalled();
    expect(verifyStoredPassword).not.toHaveBeenCalled();
    expect(changeOwnPassword).not.toHaveBeenCalled();
    expect(jar.set).not.toHaveBeenCalled();
  });

  it("changes the password, rotates the session cookie and redirects", async () => {
    await expect(submit()).rejects.toMatchObject(REDIRECT_TO_ADMIN);

    expect(verifyStoredPassword).toHaveBeenCalledExactlyOnceWith(
      CURRENT,
      "stored-hash",
    );
    expect(hashAdminPassword).toHaveBeenCalledExactlyOnceWith(NEXT);
    expect(changeOwnPassword).toHaveBeenCalledExactlyOnceWith({
      accountId: TEST_SESSION.accountId,
      passwordHash: "new-hash",
      newTokenHash: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    // The cookie carries the token whose hash was stored: not the old one.
    expect(jar.set).toHaveBeenCalledExactlyOnceWith(
      "admin_session",
      expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      expect.objectContaining({ httpOnly: true, sameSite: "lax", path: "/" }),
    );
    const token = jar.set.mock.calls[0]?.[1] as string;
    const [{ newTokenHash }] = vi.mocked(changeOwnPassword).mock.calls[0]!;
    expect(hashSessionToken(token)).toBe(newTokenHash);
    expect(token).not.toBe(TEST_SESSION.tokenHash);
    expect(revalidatePath).toHaveBeenCalledWith("/admin", "layout");
  });

  it("returns field errors without touching the database", async () => {
    const state = await submit(form({ repeat: "different" }));

    expect(state).toEqual({
      status: "invalid",
      fieldErrors: { repeat: "Hai mật khẩu mới không khớp." },
    });
    expect(getActivePasswordHash).not.toHaveBeenCalled();
    expect(verifyStoredPassword).not.toHaveBeenCalled();
    expect(changeOwnPassword).not.toHaveBeenCalled();
  });

  it("refuses a wrong current password and records it on the password-change limiter", async () => {
    vi.mocked(verifyStoredPassword).mockResolvedValue(false);

    expect(await submit()).toEqual({ status: "wrong_current" });

    expect(changeOwnPassword).not.toHaveBeenCalled();
    expect(hashAdminPassword).not.toHaveBeenCalled();
    expect(jar.set).not.toHaveBeenCalled();
    const key = `pwchange:${TEST_SESSION.accountId}`;
    for (let i = 1; i < LOGIN_LIMITS.accountFailures; i += 1) {
      expect(passwordChangeLimiter.isAllowed(key, Date.now())).toBe(true);
      passwordChangeLimiter.record(key, Date.now());
    }
    expect(passwordChangeLimiter.isAllowed(key, Date.now())).toBe(false);
    // Not the login counter of this username.
    const loginKey = `user:${TEST_SESSION.username}`;
    expect(loginLimiters.account.isAllowed(loginKey, Date.now())).toBe(true);
  });

  it("ignores anonymous failed logins for the same username", async () => {
    const loginKey = `user:${TEST_SESSION.username}`;
    for (let i = 0; i < LOGIN_LIMITS.accountFailures + 5; i += 1) {
      loginLimiters.account.record(loginKey, Date.now());
    }
    expect(loginLimiters.account.isAllowed(loginKey, Date.now())).toBe(false);

    await expect(submit()).rejects.toMatchObject(REDIRECT_TO_ADMIN);

    expect(verifyStoredPassword).toHaveBeenCalledOnce();
  });

  it("does not limit other accounts after one account is limited", async () => {
    vi.mocked(verifyStoredPassword).mockResolvedValue(false);
    for (let i = 0; i < LOGIN_LIMITS.accountFailures; i += 1) {
      await submit();
    }
    expect(await submit()).toEqual({ status: "rate_limited" });

    vi.mocked(requireAdmin).mockResolvedValue({
      ...TEST_SESSION,
      accountId: "22222222-2222-4222-8222-222222222222",
      mustChangePassword: true,
    });
    expect(await submit()).toEqual({ status: "wrong_current" });
  });

  it("answers rate_limited on the 11th wrong attempt, without verifying", async () => {
    vi.mocked(verifyStoredPassword).mockResolvedValue(false);
    for (let i = 0; i < LOGIN_LIMITS.accountFailures; i += 1) {
      expect(await submit()).toEqual({ status: "wrong_current" });
    }
    vi.mocked(verifyStoredPassword).mockClear();
    vi.mocked(getActivePasswordHash).mockClear();

    expect(await submit()).toEqual({ status: "rate_limited" });
    // Not even with the right password.
    vi.mocked(verifyStoredPassword).mockResolvedValue(true);
    expect(await submit()).toEqual({ status: "rate_limited" });

    expect(verifyStoredPassword).not.toHaveBeenCalled();
    expect(getActivePasswordHash).not.toHaveBeenCalled();
    expect(changeOwnPassword).not.toHaveBeenCalled();
  });

  it("is busy while two password checks are already running", async () => {
    for (let i = 0; i < LOGIN_LIMITS.maxConcurrent; i += 1) {
      expect(loginGate.tryAcquire()).toBe(true);
    }
    try {
      expect(await submit()).toEqual({ status: "busy" });
    } finally {
      for (let i = 0; i < LOGIN_LIMITS.maxConcurrent; i += 1) {
        loginGate.release();
      }
    }

    expect(verifyStoredPassword).not.toHaveBeenCalled();
    expect(changeOwnPassword).not.toHaveBeenCalled();
  });

  it("is server_error when the account is no longer active", async () => {
    vi.mocked(getActivePasswordHash).mockResolvedValue(null);

    expect(await submit()).toEqual({ status: "server_error" });

    expect(verifyStoredPassword).not.toHaveBeenCalled();
    expect(changeOwnPassword).not.toHaveBeenCalled();
  });

  it("is server_error, with a fixed log line, when the change fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(changeOwnPassword).mockRejectedValue(
      new Error(`boom ${CURRENT} ${NEXT}`),
    );

    expect(await submit()).toEqual({ status: "server_error" });

    expect(log).toHaveBeenCalledExactlyOnceWith(
      "admin: change password failed",
    );
    expect(jar.set).not.toHaveBeenCalled();
  });

  it("is server_error and sets no cookie when the repository changed nothing", async () => {
    vi.mocked(changeOwnPassword).mockResolvedValue(false);

    expect(await submit()).toEqual({ status: "server_error" });

    expect(jar.set).not.toHaveBeenCalled();
  });

  it("never returns a password in its state", async () => {
    vi.mocked(verifyStoredPassword).mockResolvedValue(false);

    const state = await submit();

    expect(JSON.stringify(state)).not.toContain(CURRENT);
    expect(JSON.stringify(state)).not.toContain(NEXT);
  });
});
