import { ResponseCookies } from "next/dist/compiled/@edge-runtime/cookies";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  endAdminSession,
  getAdminSession,
  requireAdmin,
  requirePermission,
  startAdminSession,
} from "./auth";
import { adminAvailable } from "./config";
import { hashSessionToken } from "./session";
import {
  createSessionRow,
  deleteAccountSessions,
  deleteSession,
  findValidSession,
  type SessionAccount,
} from "./sessions-repo";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), notFound: vi.fn() }));
vi.mock("./config", () => ({ adminAvailable: vi.fn() }));
vi.mock("./sessions-repo", () => ({
  createSessionRow: vi.fn(),
  deleteAccountSessions: vi.fn(),
  deleteSession: vi.fn(),
  findValidSession: vi.fn(),
}));

const TOKEN = "t".repeat(43);
const ACCOUNT: SessionAccount = {
  accountId: "11111111-1111-4111-8111-111111111111",
  username: "chucuahang",
  displayName: "Chủ cửa hàng",
  role: "admin",
  mustChangePassword: false,
};

const jar = { get: vi.fn(), set: vi.fn(), delete: vi.fn() };

function sendCookie(value: string, name = "admin_session"): void {
  jar.get.mockImplementation((requested: string) =>
    requested === name ? { name, value } : undefined,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(cookies).mockResolvedValue(
    jar as unknown as Awaited<ReturnType<typeof cookies>>,
  );
  vi.mocked(adminAvailable).mockReturnValue(true);
  vi.mocked(findValidSession).mockResolvedValue(ACCOUNT);
  // The real redirect() works by throwing.
  vi.mocked(redirect).mockImplementation((url) => {
    throw new Error(`redirect:${url}`);
  });
  vi.mocked(notFound).mockImplementation(() => {
    throw new Error("not-found");
  });
});

afterEach(() => vi.unstubAllEnvs());

describe("getAdminSession", () => {
  it("is null without a cookie, without a DB call", async () => {
    await expect(getAdminSession()).resolves.toBeNull();
    expect(findValidSession).not.toHaveBeenCalled();
  });

  it.each(["", "short", "t".repeat(44), `${"t".repeat(42)}!`])(
    "is null for the malformed token %j, without a DB call",
    async (value) => {
      sendCookie(value);

      await expect(getAdminSession()).resolves.toBeNull();
      expect(findValidSession).not.toHaveBeenCalled();
    },
  );

  it("is null while the admin is unavailable, without a DB call", async () => {
    sendCookie(TOKEN);
    vi.mocked(adminAvailable).mockReturnValue(false);

    await expect(getAdminSession()).resolves.toBeNull();
    expect(findValidSession).not.toHaveBeenCalled();
  });

  it("looks up the token hash and returns it with the account", async () => {
    sendCookie(TOKEN);

    await expect(getAdminSession()).resolves.toEqual({
      tokenHash: hashSessionToken(TOKEN),
      ...ACCOUNT,
    });
    expect(findValidSession).toHaveBeenCalledExactlyOnceWith(
      hashSessionToken(TOKEN),
    );
  });

  it("is null when no live session matches (e.g. a disabled account)", async () => {
    sendCookie(TOKEN);
    vi.mocked(findValidSession).mockResolvedValue(null);

    await expect(getAdminSession()).resolves.toBeNull();
  });

  it("lets a DB error propagate", async () => {
    sendCookie(TOKEN);
    vi.mocked(findValidSession).mockRejectedValue(
      new Error("admin: findValidSession failed"),
    );

    await expect(getAdminSession()).rejects.toThrow(
      "admin: findValidSession failed",
    );
  });

  it("reads only the __Host- cookie in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    sendCookie(TOKEN, "admin_session");
    await expect(getAdminSession()).resolves.toBeNull();

    sendCookie(TOKEN, "__Host-admin_session");
    await expect(getAdminSession()).resolves.not.toBeNull();
  });
});

describe("requireAdmin", () => {
  it("returns the session", async () => {
    sendCookie(TOKEN);

    await expect(requireAdmin()).resolves.toEqual({
      tokenHash: hashSessionToken(TOKEN),
      ...ACCOUNT,
    });
    expect(redirect).not.toHaveBeenCalled();
  });

  describe("while the password must be changed", () => {
    beforeEach(() => {
      sendCookie(TOKEN);
      vi.mocked(findValidSession).mockResolvedValue({
        ...ACCOUNT,
        mustChangePassword: true,
      });
    });

    it("redirects to the change page", async () => {
      await expect(requireAdmin()).rejects.toThrow(
        "redirect:/admin/doi-mat-khau",
      );
      expect(redirect).toHaveBeenCalledExactlyOnceWith("/admin/doi-mat-khau");
    });

    it("lets the change page through with allowPasswordChange", async () => {
      await expect(
        requireAdmin({ allowPasswordChange: true }),
      ).resolves.toMatchObject({ mustChangePassword: true });
      expect(redirect).not.toHaveBeenCalled();
    });

    it("sends a missing session to the login page first", async () => {
      jar.get.mockReturnValue(undefined);
      await expect(requireAdmin({ allowPasswordChange: true })).rejects.toThrow(
        "redirect:/admin/dang-nhap",
      );
    });
  });

  it("redirects to the login page without a session", async () => {
    await expect(requireAdmin()).rejects.toThrow("redirect:/admin/dang-nhap");
    expect(redirect).toHaveBeenCalledExactlyOnceWith("/admin/dang-nhap");
  });
});

describe("requirePermission", () => {
  it("returns the session when the role has the permission", async () => {
    sendCookie(TOKEN);

    await expect(requirePermission("accounts:manage")).resolves.toMatchObject({
      role: "admin",
    });
    expect(notFound).not.toHaveBeenCalled();
  });

  it.each(["collaborator", "technician"] as const)(
    "is a 404 for %s on accounts:manage",
    async (role) => {
      sendCookie(TOKEN);
      vi.mocked(findValidSession).mockResolvedValue({ ...ACCOUNT, role });

      await expect(requirePermission("accounts:manage")).rejects.toThrow(
        "not-found",
      );
    },
  );

  it("redirects a must-change account before checking the role", async () => {
    sendCookie(TOKEN);
    vi.mocked(findValidSession).mockResolvedValue({
      ...ACCOUNT,
      mustChangePassword: true,
    });

    await expect(requirePermission("requests:read_all")).rejects.toThrow(
      "redirect:/admin/doi-mat-khau",
    );
    expect(notFound).not.toHaveBeenCalled();
  });
});

describe("startAdminSession", () => {
  it("stores only the token hash and sets the cookie", async () => {
    vi.stubEnv("NODE_ENV", "production");

    await startAdminSession(ACCOUNT.accountId, TOKEN);

    expect(createSessionRow).toHaveBeenCalledExactlyOnceWith(
      hashSessionToken(TOKEN),
      ACCOUNT.accountId,
    );
    expect(jar.set).toHaveBeenCalledExactlyOnceWith(
      "__Host-admin_session",
      TOKEN,
      {
        httpOnly: true,
        secure: true,
        sameSite: "lax",
        path: "/",
        maxAge: 2_592_000,
      },
    );
  });

  it("sets no cookie when the row cannot be stored", async () => {
    vi.mocked(createSessionRow).mockRejectedValue(new Error("db down"));

    await expect(startAdminSession(ACCOUNT.accountId, TOKEN)).rejects.toThrow(
      "db down",
    );
    expect(jar.set).not.toHaveBeenCalled();
  });

  it("creates no session while the admin is unavailable", async () => {
    vi.mocked(adminAvailable).mockReturnValue(false);

    await expect(startAdminSession(ACCOUNT.accountId, TOKEN)).rejects.toThrow(
      "admin: not configured",
    );
    expect(createSessionRow).not.toHaveBeenCalled();
    expect(jar.set).not.toHaveBeenCalled();
  });
});

describe("endAdminSession", () => {
  const DELETED = {
    name: "admin_session",
    httpOnly: true,
    secure: false,
    sameSite: "lax",
    path: "/",
  };

  const DEAD: [string, () => void][] = [
    ["no cookie", () => {}],
    ["a malformed token", () => sendCookie("short")],
    [
      "a token with no live session",
      () => {
        sendCookie(TOKEN);
        vi.mocked(findValidSession).mockResolvedValue(null);
      },
    ],
    [
      "a token while the admin is unavailable",
      () => {
        sendCookie(TOKEN);
        vi.mocked(adminAvailable).mockReturnValue(false);
      },
    ],
  ];

  describe.each(["current", "all"] as const)("scope %s", (scope) => {
    it.each(DEAD)(
      "writes no session row and only clears the cookie with %s",
      async (_what, arrange) => {
        arrange();

        await endAdminSession(scope);

        expect(deleteSession).not.toHaveBeenCalled();
        expect(deleteAccountSessions).not.toHaveBeenCalled();
        expect(createSessionRow).not.toHaveBeenCalled();
        expect(jar.delete).toHaveBeenCalledExactlyOnceWith(DELETED);
      },
    );

    it("changes nothing when the session lookup fails", async () => {
      sendCookie(TOKEN);
      vi.mocked(findValidSession).mockRejectedValue(
        new Error("admin: findValidSession failed"),
      );

      await expect(endAdminSession(scope)).rejects.toThrow(
        "admin: findValidSession failed",
      );

      expect(deleteSession).not.toHaveBeenCalled();
      expect(deleteAccountSessions).not.toHaveBeenCalled();
      expect(jar.delete).not.toHaveBeenCalled();
    });
  });

  it("deletes the current row and the cookie", async () => {
    sendCookie(TOKEN);

    await endAdminSession("current");

    expect(deleteSession).toHaveBeenCalledExactlyOnceWith(
      hashSessionToken(TOKEN),
    );
    expect(deleteAccountSessions).not.toHaveBeenCalled();
    expect(jar.delete).toHaveBeenCalledExactlyOnceWith(DELETED);
  });

  it("deletes only the sessions of the own account and the cookie", async () => {
    sendCookie(TOKEN);

    await endAdminSession("all");

    expect(deleteAccountSessions).toHaveBeenCalledExactlyOnceWith(
      ACCOUNT.accountId,
    );
    expect(deleteSession).not.toHaveBeenCalled();
    expect(jar.delete).toHaveBeenCalledExactlyOnceWith(DELETED);
  });

  it.each([
    ["a live", ACCOUNT],
    ["a dead", null],
  ])("expires the __Host- cookie of %s session", async (_what, live) => {
    vi.stubEnv("NODE_ENV", "production");
    sendCookie(TOKEN, "__Host-admin_session");
    vi.mocked(findValidSession).mockResolvedValue(live);
    const sent = new Headers();
    const real = new ResponseCookies(sent);
    jar.delete.mockImplementation((options: { name: string }) =>
      real.delete(options),
    );

    await endAdminSession("current");

    expect(sent.get("set-cookie")).toBe(
      "__Host-admin_session=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Secure; HttpOnly; SameSite=lax",
    );
  });
});
