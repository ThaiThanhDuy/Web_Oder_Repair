import { afterEach, describe, expect, it, vi } from "vitest";
import { parseServerEnv } from "./env";

const VALID_URL = "postgres://app:secretpw@localhost:5433/app_dev";

function errorMessageFor(source: Record<string, string | undefined>): string {
  try {
    parseServerEnv(source);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("expected parseServerEnv to throw");
}

describe("parseServerEnv", () => {
  it("parses valid input", () => {
    expect(
      parseServerEnv({ NODE_ENV: "production", DATABASE_URL: VALID_URL }),
    ).toEqual({ NODE_ENV: "production", DATABASE_URL: VALID_URL });
  });

  it("accepts the postgresql:// scheme and defaults NODE_ENV", () => {
    const url = "postgresql://app@localhost/app_dev";

    expect(parseServerEnv({ DATABASE_URL: url })).toEqual({
      NODE_ENV: "development",
      DATABASE_URL: url,
    });
  });

  it.each([undefined, ""])("rejects DATABASE_URL = %j", (value) => {
    expect(errorMessageFor({ DATABASE_URL: value })).toBe(
      "Invalid environment variables: DATABASE_URL",
    );
  });

  it("rejects a non-postgres URL without echoing the value", () => {
    const message = errorMessageFor({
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
    });

    expect(message).toBe(
      "Invalid environment variables: NODE_ENV, DATABASE_URL",
    );
  });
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
    const first = getServerEnv();

    vi.stubEnv("DATABASE_URL", "postgres://other@localhost/other");

    expect(first.DATABASE_URL).toBe(VALID_URL);
    expect(getServerEnv()).toBe(first);
  });
});
