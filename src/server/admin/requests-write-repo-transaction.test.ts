// The statements updateRepairRequest sends, through real Drizzle over a fake pg
// client (no DB). The integration tests cannot see the row lock or what happens
// when the history insert fails half way.
import { drizzle } from "drizzle-orm/node-postgres";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import * as schema from "@/server/db/schema";
import {
  assignRequest,
  updateJobProgress,
  updateRepairRequest,
} from "./requests-write-repo";

const ID = "3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c";
const VERSION = "2026-11-30T07:05:00.123456Z";
const NOTE = "Khách Nguyễn Văn An 0912345678";
const ctx = {
  scope: { kind: "all" },
  actorId: "11111111-1111-4111-8111-111111111111",
} as const;
const input = {
  id: ID,
  status: "done" as const,
  adminNote: NOTE,
  version: VERSION,
};

type Kind = "begin" | "select" | "update" | "insert" | "commit" | "rollback";

/** The stored row is (new, null, VERSION). `failOn` makes that step throw. */
function fakeDb(failOn?: Kind, selects: unknown[][][] = []) {
  const statements: string[] = [];
  const queue = [...selects];
  const client = {
    async query(query: string | { text: string }) {
      const text = typeof query === "string" ? query : query.text;
      statements.push(text.toLowerCase());
      if (failOn && text.toLowerCase().startsWith(failOn)) {
        // Like pg: the message and detail quote the row.
        throw Object.assign(new Error(`failing row contains (${NOTE})`), {
          code: "23514",
          detail: NOTE,
        });
      }
      return {
        rows: text.startsWith("select")
          ? (queue.shift() ?? [["new", null, VERSION]])
          : [],
      };
    },
  };
  return {
    db: drizzle(client as unknown as pg.Client, { schema }),
    statements,
    kinds: () => statements.map((s) => s.split(" ")[0]),
  };
}

describe("write repo transactions: updateRepairRequest", () => {
  it("locks the row, then updates and adds history, then commits", async () => {
    const { db, statements, kinds } = fakeDb();

    await expect(updateRepairRequest(input, ctx, db)).resolves.toBe("saved");

    expect(kinds()).toEqual(["begin", "select", "update", "insert", "commit"]);
    expect(statements[1]).toMatch(/ for update$/);
    expect(statements[3]).toContain('insert into "request_status_events"');
    // Only status, note and the id travel in the UPDATE: no customer column.
    const assignments = statements[2]!.split(" set ")[1]!.split(" where ")[0]!;
    expect(assignments).not.toMatch(
      /customer_name|phone|address|description|consent_at|created_at/,
    );
  });

  it.each(["update", "insert"] as const)(
    "rolls everything back when the %s fails",
    async (step) => {
      const { db, kinds } = fakeDb(step);

      await expect(updateRepairRequest(input, ctx, db)).rejects.toThrow(
        "admin: updateRepairRequest failed",
      );

      expect(kinds().at(-1)).toBe("rollback");
      expect(kinds()).not.toContain("commit");
    },
  );

  it.each(["begin", "select", "update", "insert", "commit"] as const)(
    "throws no personal data when %s fails",
    async (step) => {
      const { db } = fakeDb(step);

      const error = await updateRepairRequest(input, ctx, db).then(
        () => expect.fail("should have failed"),
        (reason: unknown) => reason as Error,
      );

      expect(error.message).toBe("admin: updateRepairRequest failed");
      expect(error).toMatchObject({ code: "23514" });
      // Everything Next could print for an uncaught error.
      expect(Object.getOwnPropertyNames(error).sort()).toEqual([
        "code",
        "message",
        "stack",
      ]);
      expect(error.stack).not.toContain(NOTE);
      expect(error.stack).not.toContain(ID);
    },
  );
});

describe("write repo transactions: assignRequest", () => {
  const TECH = "22222222-2222-4222-8222-222222222222";
  const assign = { id: ID, assigneeId: TECH, version: VERSION };

  it("locks the assignee for share before the request for update", async () => {
    const { db, statements, kinds } = fakeDb(undefined, [
      [["technician", null]],
      [[null, VERSION]],
    ]);

    await expect(assignRequest(assign, ctx, db)).resolves.toBe("saved");

    expect(kinds()).toEqual([
      "begin",
      "select",
      "select",
      "update",
      "insert",
      "commit",
    ]);
    expect(statements[1]).toContain('from "staff_accounts"');
    expect(statements[1]).toMatch(/ for share$/);
    expect(statements[2]).toContain('from "repair_requests"');
    expect(statements[2]).toMatch(/ for update$/);
    expect(statements[4]).toContain('insert into "request_assignment_events"');
  });

  it("takes the request lock only when clearing the assignee", async () => {
    const { db, kinds } = fakeDb(undefined, [[[TECH, VERSION]]]);

    await expect(
      assignRequest({ ...assign, assigneeId: null }, ctx, db),
    ).resolves.toBe("saved");

    expect(kinds()).toEqual(["begin", "select", "update", "insert", "commit"]);
  });

  it("writes nothing for a collaborator, and refuses a technician scope", async () => {
    const { db, kinds } = fakeDb(undefined, [
      [["collaborator", null]],
      [[null, VERSION]],
    ]);

    await expect(assignRequest(assign, ctx, db)).resolves.toBe(
      "invalid_assignee",
    );
    expect(kinds()).not.toContain("update");
    expect(kinds()).not.toContain("insert");

    const other = fakeDb();
    const scope = { kind: "assigned", accountId: TECH } as const;
    await expect(
      assignRequest(assign, { ...ctx, scope }, other.db),
    ).resolves.toBe("not_found");
    expect(other.statements).toEqual([]);
  });
});

describe("write repo transactions: updateJobProgress", () => {
  const scope = { kind: "assigned", accountId: ctx.actorId } as const;
  const progress = {
    id: ID,
    toStatus: "in_progress",
    version: VERSION,
  } as const;

  it("locks the active actor for share, then the request, then writes", async () => {
    const { db, statements, kinds } = fakeDb(undefined, [
      [[ctx.actorId]],
      [["scheduled", VERSION]],
    ]);

    await expect(
      updateJobProgress(progress, { ...ctx, scope }, db),
    ).resolves.toBe("saved");

    expect(kinds()).toEqual([
      "begin",
      "select",
      "select",
      "update",
      "insert",
      "commit",
    ]);
    expect(statements[1]).toContain('from "staff_accounts"');
    expect(statements[1]).toContain('"disabled_at" is null');
    expect(statements[1]).toContain('"role" = $');
    expect(statements[1]).toMatch(/ for share$/);
    expect(statements[2]).toMatch(/ for update of "repair_requests"$/);
    expect(statements[4]).toContain('insert into "request_status_events"');
  });

  it("writes nothing and never locks the request when the actor is disabled or no longer a technician", async () => {
    const { db, statements, kinds } = fakeDb(undefined, [[]]);

    await expect(
      updateJobProgress(progress, { ...ctx, scope }, db),
    ).resolves.toBe("not_found");

    expect(kinds()).toEqual(["begin", "select", "commit"]);
    expect(statements.join("\n")).not.toContain("repair_requests");
  });

  it("refuses an all-scope caller without a query", async () => {
    const { db, statements } = fakeDb();

    await expect(updateJobProgress(progress, ctx, db)).resolves.toBe(
      "not_found",
    );
    expect(statements).toEqual([]);
  });
});
