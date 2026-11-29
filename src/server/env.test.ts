import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseServerEnv } from "./env";

const VALID_URL = "postgres://app:secretpw@localhost:5433/app_dev";
const VALID_SECRET = "test-form-token-secret-0123456789abcdef";
const VALID_ENV = {
  DATABASE_URL: VALID_URL,
  FORM_TOKEN_SECRET: VALID_SECRET,
};

function errorMessageFor(source: Record<string, string | undefined>): string {
  try {
    parseServerEnv(source);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("expected parseServerEnv to throw");
}

/** Read from the committed files, so that changing a sample value fails here. */
function committedSecret(file: string, pattern: RegExp): string {
  const secret = pattern.exec(readFileSync(file, "utf8"))?.[1];
  if (!secret) throw new Error(`no sample FORM_TOKEN_SECRET in ${file}`);
  return secret;
}

const SAMPLE_SECRETS = [
  ["env.example", committedSecret("env.example", /^FORM_TOKEN_SECRET=(\S+)$/m)],
  [
    "vitest.integration.config.mts",
    committedSecret(
      "vitest.integration.config.mts",
      /process\.env\.FORM_TOKEN_SECRET \?\?\s*"([^"]+)"/,
    ),
  ],
] as const;

describe("parseServerEnv", () => {
  it("parses valid input", () => {
    expect(parseServerEnv({ ...VALID_ENV, NODE_ENV: "production" })).toEqual({
      ...VALID_ENV,
      NODE_ENV: "production",
      TRUSTED_PROXY_HOPS: 0,
    });
  });

  it("accepts the postgresql:// scheme and defaults NODE_ENV", () => {
    const url = "postgresql://app@localhost/app_dev";

    expect(parseServerEnv({ ...VALID_ENV, DATABASE_URL: url })).toEqual({
      NODE_ENV: "development",
      DATABASE_URL: url,
      FORM_TOKEN_SECRET: VALID_SECRET,
      TRUSTED_PROXY_HOPS: 0,
    });
  });

  it.each([undefined, ""])("rejects DATABASE_URL = %j", (value) => {
    expect(errorMessageFor({ ...VALID_ENV, DATABASE_URL: value })).toBe(
      "Invalid environment variables: DATABASE_URL",
    );
  });

  it("rejects a non-postgres URL without echoing the value", () => {
    const message = errorMessageFor({
      ...VALID_ENV,
      DATABASE_URL: "mysql://app:secretpw@localhost/app",
    });

    expect(message).toContain("DATABASE_URL");
    expect(message).not.toContain("secretpw");
    expect(message).not.toContain("mysql");
  });

  it("lists every invalid variable by name only", () => {
    const message = errorMessageFor({
      NODE_ENV: "secretpw-env",
      DATABASE_URL: "secretpw",
      FORM_TOKEN_SECRET: "secretpw-short",
      TRUSTED_PROXY_HOPS: "secretpw-hops",
    });

    expect(message).toBe(
      "Invalid environment variables: NODE_ENV, DATABASE_URL, FORM_TOKEN_SECRET, TRUSTED_PROXY_HOPS",
    );
  });

  it.each([undefined, "", "shortsecret", "x".repeat(31)])(
    "rejects FORM_TOKEN_SECRET = %j by name only",
    (value) => {
      // Exact match: nothing but the name, so the value cannot be in it.
      expect(errorMessageFor({ ...VALID_ENV, FORM_TOKEN_SECRET: value })).toBe(
        "Invalid environment variables: FORM_TOKEN_SECRET",
      );
    },
  );

  it("accepts a FORM_TOKEN_SECRET of exactly 32 characters", () => {
    const secret = "x".repeat(32);

    expect(
      parseServerEnv({ ...VALID_ENV, FORM_TOKEN_SECRET: secret })
        .FORM_TOKEN_SECRET,
    ).toBe(secret);
  });

  it.each(SAMPLE_SECRETS)(
    "rejects the sample secret from %s in production, by name only",
    (_file, secret) => {
      const message = errorMessageFor({
        ...VALID_ENV,
        NODE_ENV: "production",
        FORM_TOKEN_SECRET: secret,
      });

      expect(message).toBe("Invalid environment variables: FORM_TOKEN_SECRET");
    },
  );

  it("lists a sample secret along with other invalid variables", () => {
    const message = errorMessageFor({
      NODE_ENV: "production",
      DATABASE_URL: "",
      FORM_TOKEN_SECRET: SAMPLE_SECRETS[0][1],
    });

    expect(message).toBe(
      "Invalid environment variables: DATABASE_URL, FORM_TOKEN_SECRET",
    );
  });

  it.each(
    SAMPLE_SECRETS.flatMap(([file, secret]) =>
      [undefined, "development", "test"].map(
        (nodeEnv) => [file, nodeEnv, secret] as const,
      ),
    ),
  )(
    "accepts the sample secret from %s with NODE_ENV = %j",
    (_file, nodeEnv, secret) => {
      expect(
        parseServerEnv({
          ...VALID_ENV,
          NODE_ENV: nodeEnv,
          FORM_TOKEN_SECRET: secret,
        }).FORM_TOKEN_SECRET,
      ).toBe(secret);
    },
  );

  it.each([
    [undefined, 0],
    ["", 0],
    ["0", 0],
    ["1", 1],
    ["5", 5],
  ])("parses TRUSTED_PROXY_HOPS = %j as %i", (value, expected) => {
    expect(
      parseServerEnv({ ...VALID_ENV, TRUSTED_PROXY_HOPS: value })
        .TRUSTED_PROXY_HOPS,
    ).toBe(expected);
  });

  it.each(["9", "6", "-1", "1.5", "one"])(
    "rejects TRUSTED_PROXY_HOPS = %j",
    (value) => {
      expect(errorMessageFor({ ...VALID_ENV, TRUSTED_PROXY_HOPS: value })).toBe(
        "Invalid environment variables: TRUSTED_PROXY_HOPS",
      );
    },
  );
});

describe("getServerEnv", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("reads process.env on first call and caches the result", async () => {
    vi.resetModules();
    const { getServerEnv } = await import("./env");
    vi.stubEnv("DATABASE_URL", VALID_URL);
    vi.stubEnv("FORM_TOKEN_SECRET", VALID_SECRET);
    vi.stubEnv("TRUSTED_PROXY_HOPS", "");
    const first = getServerEnv();

    vi.stubEnv("DATABASE_URL", "postgres://other@localhost/other");

    expect(first.DATABASE_URL).toBe(VALID_URL);
    expect(getServerEnv()).toBe(first);
  });
});
