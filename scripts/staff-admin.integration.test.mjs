import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { upsertAdminAccount } from "./staff-admin-core.mjs";
import { main } from "./staff-admin.mjs";
import { answeringStderr, fakeTty, sink } from "./tty.test-helpers.mjs";

// The database may hold real dev data: every case runs inside a transaction
// that is ALWAYS rolled back, and only asserts on rows it created itself. The
// CLI's own begin/commit/rollback become savepoints of that transaction.
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

async function inRollback(run) {
  await client.query("begin");
  try {
    await run();
  } finally {
    await client.query("rollback");
  }
}

async function insertAccount(username, role) {
  const { rows } = await client.query(
    `insert into staff_accounts
       (username, display_name, role, password_hash, disabled_at)
     values ($1, 'Old Name', $2, 'old-hash', now())
     returning id`,
    [username, role],
  );
  return rows[0].id;
}

async function insertRequest(assignedTo, status) {
  const { rows } = await client.query(
    `insert into repair_requests
       (customer_name, phone, address, service_category, urgency, consent_at,
        assigned_to, status)
     values ('Integration Test', '+84900000000', 'Test address', 'plumbing',
             'scheduled', now(), $1, $2)
     returning id`,
    [assignedTo, status],
  );
  return rows[0].id;
}

async function one(text, values) {
  const { rows } = await client.query(text, values);
  return rows;
}

describe("upsertAdminAccount against postgres", () => {
  it("creates an admin that does not have to change its password", async () => {
    await inRollback(async () => {
      await expect(
        upsertAdminAccount(client, {
          username: "it.new-admin",
          displayName: "New Admin",
          passwordHash: "hash-1",
        }),
      ).resolves.toBe("created");

      const [row] = await one(
        "select role, display_name, password_hash, must_change_password, disabled_at from staff_accounts where username = 'it.new-admin'",
      );
      expect(row).toEqual({
        role: "admin",
        display_name: "New Admin",
        password_hash: "hash-1",
        must_change_password: false,
        disabled_at: null,
      });
    });
  });

  it("turns a disabled technician into an admin and ends its work and sessions", async () => {
    await inRollback(async () => {
      const id = await insertAccount("it.old-tech", "technician");
      const open = await insertRequest(id, "in_progress");
      const done = await insertRequest(id, "done");
      await client.query(
        `insert into admin_sessions (token_hash, credential_tag, account_id, expires_at)
         values ($1, 'x', $2, now() + interval '1 day')`,
        ["it".padEnd(64, "0"), id],
      );

      await expect(
        upsertAdminAccount(client, {
          username: "it.old-tech",
          displayName: "Promoted",
          passwordHash: "hash-2",
        }),
      ).resolves.toBe("updated");

      const [account] = await one(
        "select role, display_name, password_hash, must_change_password, disabled_at from staff_accounts where id = $1",
        [id],
      );
      expect(account).toEqual({
        role: "admin",
        display_name: "Promoted",
        password_hash: "hash-2",
        must_change_password: false,
        disabled_at: null,
      });
      const jobs = await one(
        "select id, assigned_to from repair_requests where id = any($1)",
        [[open, done]],
      );
      expect(
        Object.fromEntries(jobs.map((j) => [j.id, j.assigned_to])),
      ).toEqual({ [open]: null, [done]: id });
      const events = await one(
        `select request_id, from_account_id, to_account_id, actor_id
           from request_assignment_events where request_id = any($1)`,
        [[open, done]],
      );
      expect(events).toEqual([
        {
          request_id: open,
          from_account_id: id,
          to_account_id: null,
          actor_id: null,
        },
      ]);
      expect(
        await one("select 1 from admin_sessions where account_id = $1", [id]),
      ).toEqual([]);
    });
  });

  it("keeps another account's jobs", async () => {
    await inRollback(async () => {
      const other = await insertAccount("it.other-tech", "technician");
      const job = await insertRequest(other, "new");
      await insertAccount("it.promote-me", "collaborator");

      await upsertAdminAccount(client, {
        username: "it.promote-me",
        displayName: "Promoted",
        passwordHash: "hash-3",
      });

      const [row] = await one(
        "select assigned_to from repair_requests where id = $1",
        [job],
      );
      expect(row.assigned_to).toBe(other);
    });
  });
});

describe("main against postgres", () => {
  /** The CLI's transaction becomes a savepoint; nothing is ever committed. */
  function savepointClient() {
    const map = {
      begin: "savepoint cli",
      commit: "release savepoint cli",
      rollback: "rollback to savepoint cli",
    };
    return {
      connect: async () => {},
      end: async () => {},
      query: (query, values) => {
        const text = typeof query === "string" ? query : query.text;
        return client.query(map[text] ?? text, values);
      },
    };
  }

  async function runCli(answers) {
    const input = fakeTty();
    const stderr = answeringStderr(input, answers);
    const code = await main([], {
      input,
      stdout: sink(),
      stderr,
      env: { DATABASE_URL: "postgres://unused" },
      createClient: savepointClient,
    });
    return { code, stderr: stderr.text };
  }

  it("creates, then updates, the same admin", async () => {
    await inRollback(async () => {
      const password = "throwaway-test-password";
      const answers = [
        "It.Cli-Admin\n",
        "Cli Admin\n",
        `${password}\r`,
        `${password}\r`,
      ];

      const first = await runCli([...answers]);
      expect(first.code).toBe(0);
      expect(first.stderr).toMatch(/staff-admin: admin account created\n$/);

      const second = await runCli([...answers]);
      expect(second.code).toBe(0);
      expect(second.stderr).toMatch(
        /staff-admin: admin account updated \(its sessions were ended\)\n$/,
      );

      const rows = await one(
        "select role, must_change_password, password_hash from staff_accounts where username = 'it.cli-admin'",
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].role).toBe("admin");
      expect(rows[0].must_change_password).toBe(false);
      expect(rows[0].password_hash).toMatch(/^argon2id\.v19\./);
    });
  });
});
