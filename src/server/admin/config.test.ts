import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseAdminConfig } from "./config";

// Well-formed but not derived from any password: parsing never runs argon2.
const HASH = `argon2id.v19.m19456.t2.p1.${"A".repeat(22)}.${"B".repeat(43)}`;
const OTHER_HASH = `argon2id.v19.m19456.t2.p1.${"A".repeat(22)}.${"C".repeat(43)}`;
const VALID_ENV = { ADMIN_USERNAME: "chucuahang", ADMIN_PASSWORD_HASH: HASH };
const BOTH = ["ADMIN_USERNAME", "ADMIN_PASSWORD_HASH"];

function tagOf(source: Record<string, string>): string {
  const { config } = parseAdminConfig(source);
  if (!config.configured) throw new Error("expected a configured admin");
  return config.credentialTag;
}

describe("parseAdminConfig", () => {
  it("is configured for valid input", () => {
    const { config, invalid } = parseAdminConfig(VALID_ENV);

    expect(invalid).toEqual([]);
    expect(config).toMatchObject({
      configured: true,
      username: "chucuahang",
      hash: { memory: 19456, passes: 2, parallelism: 1 },
    });
  });

  it("derives the credential tag from the username and the stored hash", () => {
    const tag = tagOf(VALID_ENV);

    expect(tag).toBe(
      createHash("sha256")
        .update(`chucuahang\n${HASH}`)
        .digest("hex")
        .slice(0, 32),
    );
    expect(tagOf({ ...VALID_ENV })).toBe(tag);
    expect(tagOf({ ...VALID_ENV, ADMIN_PASSWORD_HASH: OTHER_HASH })).not.toBe(
      tag,
    );
    expect(tagOf({ ...VALID_ENV, ADMIN_USERNAME: "someone" })).not.toBe(tag);
  });

  it("trims and lowercases the username", () => {
    const source = { ...VALID_ENV, ADMIN_USERNAME: "  ChuCuaHang " };

    expect(parseAdminConfig(source).config).toMatchObject({
      username: "chucuahang",
    });
    expect(tagOf(source)).toBe(tagOf(VALID_ENV));
  });

  it.each([
    ["nothing is set", {}, BOTH],
    ["both are empty", { ADMIN_USERNAME: "", ADMIN_PASSWORD_HASH: "" }, BOTH],
    ["the username is missing", { ADMIN_PASSWORD_HASH: HASH }, [BOTH[0]]],
    ["the hash is missing", { ADMIN_USERNAME: "chucuahang" }, [BOTH[1]]],
  ])("is not configured when %s", (_name, source, expected) => {
    expect(parseAdminConfig(source)).toEqual({
      config: { configured: false },
      invalid: expected,
    });
  });

  it.each(["ab", "a".repeat(33), "chu cua hang", "chủ-nhà", "owner@home"])(
    "rejects the username %j",
    (username) => {
      const source = { ...VALID_ENV, ADMIN_USERNAME: username };

      expect(parseAdminConfig(source)).toEqual({
        config: { configured: false },
        invalid: ["ADMIN_USERNAME"],
      });
    },
  );

  it.each([
    "plain-throwaway-value",
    `$argon2id$v=19$m=19456,t=2,p=1$${"A".repeat(22)}$${"B".repeat(43)}`,
    HASH.replace("m19456", "m99999"),
    `${HASH} `,
  ])("rejects a bad hash (case %#)", (hash) => {
    const source = { ...VALID_ENV, ADMIN_PASSWORD_HASH: hash };

    expect(parseAdminConfig(source)).toEqual({
      config: { configured: false },
      invalid: ["ADMIN_PASSWORD_HASH"],
    });
  });

  it("is not configured without argon2", () => {
    expect(parseAdminConfig(VALID_ENV, { argon2Available: false })).toEqual({
      config: { configured: false },
      invalid: ["argon2"],
    });
  });
});

describe("getAdminConfig", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  /** A fresh module, so that each test starts with an empty cache. */
  async function load(username: string, hash: string) {
    vi.resetModules();
    vi.stubEnv("ADMIN_USERNAME", username);
    vi.stubEnv("ADMIN_PASSWORD_HASH", hash);
    const logs = (["log", "warn", "error", "info"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => {}),
    );
    const { getAdminConfig } = await import("./config");
    return {
      getAdminConfig,
      logged: () => logs.flatMap((spy) => spy.mock.calls),
    };
  }

  it("logs one line with names only, never values", async () => {
    const { getAdminConfig, logged } = await load(
      "Private Name",
      "private-throwaway-value",
    );

    expect(getAdminConfig()).toEqual({ configured: false });
    expect(getAdminConfig()).toEqual({ configured: false });
    expect(logged()).toEqual([
      [
        "admin: disabled (invalid or missing: ADMIN_USERNAME, ADMIN_PASSWORD_HASH)",
      ],
    ]);
  });

  it("caches a valid config and logs nothing", async () => {
    const { getAdminConfig, logged } = await load("chucuahang", HASH);

    const first = getAdminConfig();
    vi.stubEnv("ADMIN_PASSWORD_HASH", "");

    expect(first.configured).toBe(true);
    expect(getAdminConfig()).toBe(first);
    expect(logged()).toEqual([]);
  });
});
