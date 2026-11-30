import { ResponseCookies } from "next/dist/compiled/@edge-runtime/cookies";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  endAdminSession,
  getAdminSession,
  requireAdmin,
  startAdminSession,
} from "./auth";
import { getAdminConfig, type AdminConfig } from "./config";
import { hashSessionToken } from "./session";
import {
  createSessionRow,
  deleteAllSessions,
  deleteSession,
  findValidSession,
} from "./sessions-repo";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("./config", () => ({ getAdminConfig: vi.fn() }));
vi.mock("./sessions-repo", () => ({
  createSessionRow: vi.fn(),
  deleteAllSessions: vi.fn(),
  deleteSession: vi.fn(),
  findValidSession: vi.fn(),
}));

const TOKEN = "t".repeat(43);
const TAG = "a".repeat(32);
const CONFIGURED: AdminConfig = {
  configured: true,
  username: "chucuahang",
  hash: {
    memory: 19456,
    passes: 2,
    parallelism: 1,
    salt: Buffer.alloc(16),
    tag: Buffer.alloc(32),
  },
  credentialTag: TAG,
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
  vi.mocked(getAdminConfig).mockReturnValue(CONFIGURED);
  vi.mocked(findValidSession).mockResolvedValue(true);
  // The real redirect() works by throwing.
  vi.mocked(redirect).mockImplementation((url) => {
    throw new Error(`redirect:${url}`);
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

  it("is null without a configured admin, without a DB call", async () => {
    sendCookie(TOKEN);
    vi.mocked(getAdminConfig).mockReturnValue({ configured: false });

    await expect(getAdminSession()).resolves.toBeNull();
    expect(findValidSession).not.toHaveBeenCalled();
  });

  it("looks up the token hash with the current credential tag", async () => {
    sendCookie(TOKEN);

    await expect(getAdminSession()).resolves.toEqual({
      tokenHash: hashSessionToken(TOKEN),
    });
    expect(findValidSession).toHaveBeenCalledExactlyOnceWith(
      hashSessionToken(TOKEN),
      TAG,
    );
  });

  it("is null when no live session matches", async () => {
    sendCookie(TOKEN);
    vi.mocked(findValidSession).mockResolvedValue(false);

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
    });
    expect(redirect).not.toHaveBeenCalled();
  });

  it("redirects to the login page without a session", async () => {
    await expect(requireAdmin()).rejects.toThrow("redirect:/admin/dang-nhap");
    expect(redirect).toHaveBeenCalledExactlyOnceWith("/admin/dang-nhap");
  });
});

describe("startAdminSession", () => {
  it("stores only the token hash and sets the cookie", async () => {
    vi.stubEnv("NODE_ENV", "production");

    await startAdminSession(TOKEN);

    expect(createSessionRow).toHaveBeenCalledExactlyOnceWith(
      hashSessionToken(TOKEN),
      TAG,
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

    await expect(startAdminSession(TOKEN)).rejects.toThrow("db down");
    expect(jar.set).not.toHaveBeenCalled();
  });

  it("creates no session without a configured admin", async () => {
    vi.mocked(getAdminConfig).mockReturnValue({ configured: false });

    await expect(startAdminSession(TOKEN)).rejects.toThrow(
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
        vi.mocked(findValidSession).mockResolvedValue(false);
      },
    ],
    [
      "a token while the admin is not configured",
      () => {
        sendCookie(TOKEN);
        vi.mocked(getAdminConfig).mockReturnValue({ configured: false });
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
        expect(deleteAllSessions).not.toHaveBeenCalled();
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
      expect(deleteAllSessions).not.toHaveBeenCalled();
      expect(jar.delete).not.toHaveBeenCalled();
    });
  });

  it("deletes the current row and the cookie", async () => {
    sendCookie(TOKEN);

    await endAdminSession("current");

    expect(deleteSession).toHaveBeenCalledExactlyOnceWith(
      hashSessionToken(TOKEN),
    );
    expect(deleteAllSessions).not.toHaveBeenCalled();
    expect(jar.delete).toHaveBeenCalledExactlyOnceWith(DELETED);
  });

  it("deletes all rows and the cookie", async () => {
    sendCookie(TOKEN);

    await endAdminSession("all");

    expect(deleteAllSessions).toHaveBeenCalledOnce();
    expect(deleteSession).not.toHaveBeenCalled();
    expect(jar.delete).toHaveBeenCalledExactlyOnceWith(DELETED);
  });

  it.each([
    ["a live", true],
    ["a dead", false],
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
