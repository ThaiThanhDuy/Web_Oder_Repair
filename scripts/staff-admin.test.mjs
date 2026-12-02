import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { OPEN_STATUSES as APP_OPEN_STATUSES } from "../src/lib/admin";
import { parseAdminHash, verifyAdminPassword } from "./admin-password-core.mjs";
import { OPEN_STATUSES, upsertAdminAccount } from "./staff-admin-core.mjs";
import { main } from "./staff-admin.mjs";
import { answeringStderr, fakeTty, sink } from "./tty.test-helpers.mjs";

const CLI_PATH = fileURLToPath(new URL("./staff-admin.mjs", import.meta.url));
const PASSWORD = "throwaway-test-password";
const URL_WITH_SECRET = "postgres://app:s3cret-pass@db.invalid:1/never";

/**
 * A pg client that records the queries and answers from `reply(text, values)`
 * (default: no rows).
 */
function fakeClient(reply = () => ({ rows: [] })) {
  const calls = [];
  return {
    calls,
    connect: async () => {},
    end: async () => {},
    async query(query, values) {
      const text = typeof query === "string" ? query : query.text;
      calls.push({ text, values });
      return reply(text, values);
    },
  };
}

/** Answers each prompt with the next entry: username, name, password, repeat. */
async function run(answers, { client = fakeClient(), env, argv = [] } = {}) {
  const input = fakeTty();
  const stdout = sink();
  const stderr = answeringStderr(input, [...answers]);
  const created = [];
  const code = await main(argv, {
    input,
    stdout,
    stderr,
    env: env ?? { DATABASE_URL: URL_WITH_SECRET },
    createClient: (url) => {
      created.push(url);
      return client;
    },
  });
  return { code, stdout: stdout.text, stderr: stderr.text, client, created };
}

const GOOD = ["Tho.An\n", "Anh  Thợ\n", `${PASSWORD}\r`, `${PASSWORD}\r`];
const PROMPTS = "Username: Display name: New password: \nRepeat password: \n";

describe("upsertAdminAccount", () => {
  const input = { username: "boss", displayName: "Boss", passwordHash: "h" };

  it("keeps the open statuses in step with the app", () => {
    expect(OPEN_STATUSES).toEqual([...APP_OPEN_STATUSES]);
  });

  it("inserts a new admin without a forced password change", async () => {
    const client = fakeClient();

    await expect(upsertAdminAccount(client, input)).resolves.toBe("created");

    expect(client.calls).toHaveLength(2);
    expect(client.calls[0]?.text).toMatch(/for update/);
    expect(client.calls[1]?.text).toMatch(/'admin'.*false/s);
    expect(client.calls[1]?.values).toEqual(["boss", "Boss", "h"]);
  });

  it("promotes a technician: frees open jobs, records events, ends sessions", async () => {
    const client = fakeClient((text) => {
      if (/^select/.test(text))
        return { rows: [{ id: "acc", role: "technician" }] };
      if (/^update repair_requests/.test(text)) {
        return { rows: [{ id: "r1" }, { id: "r2" }] };
      }
      return { rows: [] };
    });

    await expect(upsertAdminAccount(client, input)).resolves.toBe("updated");

    const [, free, events, update, sessions] = client.calls;
    expect(free?.values).toEqual(["acc", OPEN_STATUSES]);
    expect(events?.text).toMatch(/request_assignment_events/);
    expect(events?.text).toMatch(/null, null/);
    expect(events?.values).toEqual([["r1", "r2"], "acc"]);
    expect(update?.text).toMatch(/disabled_at = null/);
    expect(update?.text).toMatch(/must_change_password = false/);
    expect(update?.values).toEqual(["acc", "Boss", "h"]);
    expect(sessions?.text).toMatch(/delete from admin_sessions/);
    expect(sessions?.values).toEqual(["acc"]);
    expect(client.calls).toHaveLength(5);
  });

  it("leaves jobs alone for a non-technician and skips events when none are open", async () => {
    const collaborator = fakeClient((text) =>
      /^select/.test(text)
        ? { rows: [{ id: "acc", role: "collaborator" }] }
        : { rows: [] },
    );
    await upsertAdminAccount(collaborator, input);
    expect(collaborator.calls.map((c) => c.text.split(/\s+/)[0])).toEqual([
      "select",
      "update",
      "delete",
    ]);

    const idle = fakeClient((text) =>
      /^select/.test(text)
        ? { rows: [{ id: "acc", role: "technician" }] }
        : { rows: [] },
    );
    await upsertAdminAccount(idle, input);
    expect(
      idle.calls.some((c) => /request_assignment_events/.test(c.text)),
    ).toBe(false);
  });
});

describe("main", () => {
  it("creates the account: normalised names, a verifiable hash, empty stdout", async () => {
    const result = await run(GOOD);

    expect(result.code).toBe(0);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      `${PROMPTS}staff-admin: admin account created\n`,
    );
    expect(result.created).toEqual([URL_WITH_SECRET]);
    const texts = result.client.calls.map((c) => c.text.split(/\s+/)[0]);
    expect(texts).toEqual(["begin", "select", "insert", "commit"]);
    const [username, displayName, hash] = result.client.calls[2].values;
    expect([username, displayName]).toEqual(["tho.an", "Anh Thợ"]);
    await expect(
      verifyAdminPassword(PASSWORD, parseAdminHash(hash)),
    ).resolves.toBe(true);
    expect(result.stderr).not.toContain(PASSWORD);
  });

  it("reports an update and that sessions were ended", async () => {
    const client = fakeClient((text) =>
      /^select/.test(text)
        ? { rows: [{ id: "acc", role: "admin" }] }
        : { rows: [] },
    );
    const result = await run(GOOD, { client });

    expect(result.code).toBe(0);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      `${PROMPTS}staff-admin: admin account updated (its sessions were ended)\n`,
    );
  });

  it.each([
    [
      "an invalid username",
      ["Bad Name\n", "Name\n", `${PASSWORD}\r`, `${PASSWORD}\r`],
      "staff-admin: username must be 3-32 characters a-z 0-9 . _ -",
    ],
    [
      "an empty display name",
      ["good.name\n", "  \n", `${PASSWORD}\r`, `${PASSWORD}\r`],
      "staff-admin: display name must be 1-60 characters",
    ],
    [
      "a long display name",
      ["good.name\n", `${"x".repeat(61)}\n`, `${PASSWORD}\r`, `${PASSWORD}\r`],
      "staff-admin: display name must be 1-60 characters",
    ],
    [
      "different passwords",
      ["good.name\n", "Name\n", `${PASSWORD}\r`, "throwaway-other-password\r"],
      "staff-admin: passwords do not match",
    ],
    [
      "a short password",
      ["good.name\n", "Name\n", "too-short\r", "too-short\r"],
      "staff-admin: password must be 12-128 characters with at least 6 different characters",
    ],
    [
      "a simple password",
      ["good.name\n", "Name\n", "aaaaaaaaaaaa\r", "aaaaaaaaaaaa\r"],
      "staff-admin: password must be 12-128 characters with at least 6 different characters",
    ],
  ])(
    "exits 1 for %s without touching the database",
    async (_n, answers, message) => {
      const result = await run(answers);

      expect(result.code).toBe(1);
      expect(result.stdout).toBe("");
      expect(result.stderr).toBe(`${PROMPTS}${message}\n`);
      expect(result.created).toEqual([]);
    },
  );

  it("exits 130 when cancelled at a hidden prompt, without touching the database", async () => {
    const result = await run(["a.b.c\n", "Name\n", "\x03"]);

    expect(result.code).toBe(130);
    expect(result.stdout).toBe("");
    expect(result.created).toEqual([]);
  });

  it("rolls back and reports only the error code on a database error", async () => {
    const client = fakeClient((text) => {
      if (/^insert/.test(text)) {
        throw Object.assign(new Error(`failed with ${URL_WITH_SECRET}`), {
          code: "23505",
        });
      }
      return { rows: [] };
    });
    const result = await run(GOOD, { client });

    expect(result.code).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(`${PROMPTS}staff-admin: failed (23505)\n`);
    expect(client.calls.at(-1)?.text).toBe("rollback");
    expect(client.calls.some((c) => c.text === "commit")).toBe(false);
  });

  it("does not leak the URL when connecting fails", async () => {
    const client = fakeClient();
    client.connect = async () => {
      throw new Error(`getaddrinfo ENOTFOUND ${URL_WITH_SECRET}`);
    };
    const result = await run(GOOD, { client });

    expect(result.code).toBe(1);
    expect(result.stderr).toBe(`${PROMPTS}staff-admin: failed (unknown)\n`);
    expect(client.calls).toEqual([]);
  });
});

describe("main refusals", () => {
  async function refuse({ argv = [], isTTY = true, env } = {}) {
    const stdout = sink();
    const stderr = sink();
    const created = [];
    const code = await main(argv, {
      input: fakeTty({ isTTY }),
      stdout,
      stderr,
      env: env ?? { DATABASE_URL: URL_WITH_SECRET },
      createClient: (url) => {
        created.push(url);
        return fakeClient();
      },
    });
    return { code, stdout: stdout.text, stderr: stderr.text, created };
  }

  it("refuses arguments without repeating them", async () => {
    const result = await refuse({ argv: [PASSWORD] });

    expect(result).toEqual({
      code: 2,
      stdout: "",
      stderr:
        "usage: staff-admin.mjs (no arguments; you will be asked for the account details)\n",
      created: [],
    });
  });

  it("refuses a non-terminal input", async () => {
    const result = await refuse({ isTTY: false });

    expect(result.code).toBe(2);
    expect(result.stderr).toBe(
      "staff-admin: run this in an interactive terminal\n",
    );
  });

  it.each([{}, { DATABASE_URL: "" }, { DATABASE_URL: "  " }])(
    "refuses an unset DATABASE_URL %j",
    async (env) => {
      const result = await refuse({ env });

      expect(result.code).toBe(2);
      expect(result.stdout).toBe("");
      expect(result.stderr).toBe("staff-admin: DATABASE_URL is not set\n");
    },
  );

  describe("without argon2", () => {
    const original = crypto.argon2;
    afterEach(() => {
      crypto.argon2 = original;
    });

    it("exits 1", async () => {
      crypto.argon2 = undefined;
      const result = await refuse();

      expect(result.code).toBe(1);
      expect(result.stderr).toMatch(/^staff-admin: this Node has no argon2/);
    });
  });
});

describe("staff-admin.mjs process", () => {
  const runCli = (args, input, env = {}) =>
    spawnSync(process.execPath, [CLI_PATH, ...args], {
      input,
      encoding: "utf8",
      timeout: 20_000,
      env: { ...process.env, DATABASE_URL: URL_WITH_SECRET, ...env },
    });

  it("refuses arguments without repeating them", () => {
    const result = runCli([PASSWORD], "");

    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toMatch(/^usage: staff-admin\.mjs/);
    expect(result.stderr).not.toContain(PASSWORD);
  });

  it("refuses a piped stdin", () => {
    const result = runCli([], `a.b.c\nName\n${PASSWORD}\n${PASSWORD}\n`);

    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      "staff-admin: run this in an interactive terminal\n",
    );
  });
});
