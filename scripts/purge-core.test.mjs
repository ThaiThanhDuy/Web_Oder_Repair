import { describe, expect, it } from "vitest";
import {
  GuardError,
  RETENTION_MONTHS,
  UsageError,
  parsePurgeArgs,
  purgeExpired,
  safeErrorCode,
} from "./purge-core.mjs";

describe("parsePurgeArgs", () => {
  const defaults = { dryRun: false, repeat: false, cutoff: null };

  it.each([
    [[], {}],
    [["--dry-run"], { dryRun: true }],
    [["--repeat"], { repeat: true }],
    [["--repeat", "--dry-run"], { repeat: true, dryRun: true }],
    [["--cutoff=2000-06-01T00:00:00Z"], { cutoff: "2000-06-01T00:00:00Z" }],
    [["--cutoff=2000-06-01T07:30+07:00"], { cutoff: "2000-06-01T07:30+07:00" }],
    [
      ["--cutoff=2000-02-29T23:59:59.123456-05:30", "--dry-run"],
      { dryRun: true, cutoff: "2000-02-29T23:59:59.123456-05:30" },
    ],
  ])("accepts %j", (argv, expected) => {
    expect(parsePurgeArgs(argv)).toEqual({ ...defaults, ...expected });
  });

  it.each([
    [["--force"]],
    [["--dryrun"]],
    [["--dry-run=false"]],
    [["dry-run"]],
    [[""]],
    [["--cutoff", "2000-06-01T00:00:00Z"]],
    [["--dry-run", "--dry-run"]],
    [["--repeat", "--repeat"]],
    [["--cutoff=2000-06-01T00:00:00Z", "--cutoff=1999-06-01T00:00:00Z"]],
    [["--cutoff="]],
    [["--cutoff=yesterday"]],
    [["--cutoff=2000-06-01"]],
    [["--cutoff=2000-06-01T00:00:00"]],
    [["--cutoff=2000-06-01 00:00:00Z"]],
    [["--cutoff=2000-06-01T00:00:00+07"]],
    [["--cutoff=2000-06-01T00:00:00Z "]],
    [["--cutoff=2000-13-01T00:00:00Z"]],
    [["--cutoff=2000-00-01T00:00:00Z"]],
    [["--cutoff=2000-02-30T00:00:00Z"]],
    [["--cutoff=2001-02-29T00:00:00Z"]],
    [["--cutoff=2000-06-01T24:00:00Z"]],
    [["--cutoff=2000-06-01T00:60:00Z"]],
    [["--cutoff=2000-06-01T00:00:60Z"]],
    [["--cutoff=2000-06-01T00:00:00+99:00"]],
    [["--cutoff=0000-06-01T00:00:00Z"]],
    [["--repeat", "--cutoff=2000-06-01T00:00:00Z"]],
    [["--cutoff=2000-06-01T00:00:00Z", "--repeat"]],
  ])("rejects %j", (argv) => {
    expect(() => parsePurgeArgs(argv)).toThrow(UsageError);
  });
});

const FLOOR = new Date("2024-11-29T00:00:00Z");

// Records every query and answers them in the order purgeExpired sends them.
function fakeClient({ allowed = true } = {}) {
  const results = [
    { rows: [{ allowed, cutoff: FLOOR }] },
    { rows: [{ requests: 3, events: 5 }] },
    { rows: [], rowCount: 2 },
  ];
  const calls = [];
  return {
    calls,
    async query(text, params) {
      calls.push({ text, params });
      return results[calls.length - 1];
    },
  };
}

const isDelete = ({ text }) => /\bdelete\s+from\b/i.test(text);

describe("purgeExpired", () => {
  it("keeps data for 24 months", () => {
    expect(RETENTION_MONTHS).toBe(24);
  });

  it("issues no delete on a dry run", async () => {
    const client = fakeClient();

    const result = await purgeExpired(client, { cutoff: null, dryRun: true });

    expect(result).toEqual({ requests: 3, events: 5, cutoff: FLOOR });
    expect(client.calls).toHaveLength(2);
    expect(client.calls.filter(isDelete)).toHaveLength(0);
  });

  it("deletes once and reports the deleted row count", async () => {
    const client = fakeClient();

    const result = await purgeExpired(client, { cutoff: null, dryRun: false });

    expect(result).toEqual({ requests: 2, events: 5, cutoff: FLOOR });
    expect(client.calls.filter(isDelete)).toHaveLength(1);
    expect(client.calls.at(-1).text).toContain(
      "where updated_at < coalesce($2::timestamptz, now() - make_interval(months => $1::int))",
    );
  });

  it.each([false, null, undefined])(
    "refuses without a delete when allowed is %s",
    async (allowed) => {
      const client = fakeClient();
      client.query = async (text, params) => {
        client.calls.push({ text, params });
        return { rows: [{ allowed, cutoff: FLOOR }] };
      };

      await expect(
        purgeExpired(client, {
          cutoff: "2999-01-01T00:00:00Z",
          dryRun: false,
        }),
      ).rejects.toThrow(GuardError);
      expect(client.calls).toHaveLength(1);
      expect(client.calls.filter(isDelete)).toHaveLength(0);
    },
  );

  it.each([null, "2000-06-01T00:00:00Z"])(
    "always passes [24, cutoff] for cutoff %s",
    async (cutoff) => {
      const client = fakeClient();

      await purgeExpired(client, { cutoff, dryRun: false });

      expect(client.calls).toHaveLength(3);
      for (const { params } of client.calls) {
        expect(params).toEqual([24, cutoff]);
      }
    },
  );

  it("leaves the transaction to the caller", async () => {
    const client = fakeClient();

    await purgeExpired(client, { cutoff: null, dryRun: false });

    for (const { text } of client.calls) {
      expect(text).not.toMatch(/\b(begin|commit|rollback|savepoint)\b/i);
    }
  });
});

describe("safeErrorCode", () => {
  it.each(["23505", "28P01", "ECONNREFUSED", "ERR_INVALID_URL"])(
    "keeps %s",
    (code) => {
      expect(safeErrorCode({ code })).toBe(code);
    },
  );

  // pg's own timeouts carry no code, only these fixed messages.
  it.each([
    ["Query read timeout", "CLIENT_QUERY_TIMEOUT"],
    ["timeout expired", "CONNECT_TIMEOUT"],
  ])("names pg's client-side %j", (message, code) => {
    expect(safeErrorCode(new Error(message))).toBe(code);
  });

  it.each([
    [new Error("Query read timeout for +84912345678")],
    [new Error("toString")],
    [{ code: "bad code!" }],
    [{ code: "postgres://app:secret@db/app" }],
    [{ code: "A".repeat(65) }],
    [{ code: "" }],
    [{ code: 23505 }],
    [new Error("secret")],
    [null],
    [undefined],
    ["ECONNREFUSED"],
  ])("returns unknown for %s", (error) => {
    expect(safeErrorCode(error)).toBe("unknown");
  });
});
