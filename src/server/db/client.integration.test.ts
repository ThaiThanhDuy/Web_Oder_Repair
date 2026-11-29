import { afterAll, describe, expect, it } from "vitest";
import { closeDb, pingDb } from "./client";

afterAll(closeDb);

describe("database client", () => {
  it("pings the database", async () => {
    await expect(pingDb()).resolves.toBe(true);
  });
});
