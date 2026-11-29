import { beforeEach, describe, expect, it, vi } from "vitest";
import { pingDb } from "@/server/db/client";
import { dynamic, GET } from "./route";

vi.mock("@/server/db/client", () => ({ pingDb: vi.fn() }));

describe("GET /api/health", () => {
  beforeEach(() => {
    vi.mocked(pingDb).mockReset();
  });

  it("is always rendered dynamically", () => {
    expect(dynamic).toBe("force-dynamic");
  });

  it.each([
    { isUp: true, status: 200, body: { status: "ok", db: "up" } },
    { isUp: false, status: 503, body: { status: "error", db: "down" } },
  ])(
    "returns $status when pingDb resolves $isUp",
    async ({ isUp, status, body }) => {
      vi.mocked(pingDb).mockResolvedValue(isUp);

      const response = await GET();

      expect(response.status).toBe(status);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      await expect(response.json()).resolves.toEqual(body);
    },
  );
});
