import { afterEach, describe, expect, it, vi } from "vitest";

const IGNORED =
  "admin: ADMIN_USERNAME and ADMIN_PASSWORD_HASH are ignored (staff accounts are in the database)";

describe("adminAvailable", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.doUnmock("./password");
  });

  /** A fresh module, so that each test starts with an empty cache. */
  async function load(opts: {
    argon2: boolean;
    username?: string;
    hash?: string;
  }) {
    vi.resetModules();
    vi.stubEnv("ADMIN_USERNAME", opts.username ?? "");
    vi.stubEnv("ADMIN_PASSWORD_HASH", opts.hash ?? "");
    vi.doMock("./password", () => ({ argon2Available: () => opts.argon2 }));
    const logs = (["log", "warn", "error", "info"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => {}),
    );
    const { adminAvailable } = await import("./config");
    return {
      adminAvailable,
      logged: () => logs.flatMap((spy) => spy.mock.calls),
    };
  }

  it("is available and silent when argon2 loads and no ADMIN_* is set", async () => {
    const { adminAvailable, logged } = await load({ argon2: true });

    expect(adminAvailable()).toBe(true);
    expect(adminAvailable()).toBe(true);
    expect(logged()).toEqual([]);
  });

  it("is unavailable without argon2 and logs that once", async () => {
    const { adminAvailable, logged } = await load({ argon2: false });

    expect(adminAvailable()).toBe(false);
    expect(adminAvailable()).toBe(false);
    expect(logged()).toEqual([["admin: disabled (argon2 unavailable)"]]);
  });

  it("warns once that ADMIN_* is ignored, never printing the values", async () => {
    const { adminAvailable, logged } = await load({
      argon2: true,
      username: "private-name-value",
      hash: "private-hash-value",
    });

    expect(adminAvailable()).toBe(true);
    expect(adminAvailable()).toBe(true);
    expect(logged()).toEqual([[IGNORED]]);
  });

  it("warns when only one of the two variables is set", async () => {
    const { adminAvailable, logged } = await load({
      argon2: true,
      hash: "private-hash-value",
    });

    adminAvailable();
    expect(logged()).toEqual([[IGNORED]]);
  });
});
