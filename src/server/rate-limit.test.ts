import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRateLimiter, type RateLimiter } from "./rate-limit";

const WINDOW_MS = 10_000;

function recordTimes(
  limiter: RateLimiter,
  key: string,
  times: number,
  nowMs: number,
): void {
  for (let i = 0; i < times; i += 1) limiter.record(key, nowMs);
}

describe("createRateLimiter", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("allows `limit` hits and then blocks that key only", () => {
    const limiter = createRateLimiter({ limit: 3, windowMs: WINDOW_MS });

    for (let i = 0; i < 3; i += 1) {
      expect(limiter.isAllowed("a", i)).toBe(true);
      limiter.record("a", i);
    }

    expect(limiter.isAllowed("a", 3)).toBe(false);
    expect(limiter.isAllowed("b", 3)).toBe(true);
  });

  it("resets after the window, counted from the first hit", () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: WINDOW_MS });
    limiter.record("a", 1_000);
    limiter.record("a", 9_000);

    expect(limiter.isAllowed("a", 1_000 + WINDOW_MS - 1)).toBe(false);
    expect(limiter.isAllowed("a", 1_000 + WINDOW_MS)).toBe(true);

    // The new window starts empty and enforces the limit again.
    recordTimes(limiter, "a", 1, 1_000 + WINDOW_MS);
    expect(limiter.isAllowed("a", 1_000 + WINDOW_MS)).toBe(true);
    recordTimes(limiter, "a", 1, 1_000 + WINDOW_MS);
    expect(limiter.isAllowed("a", 1_000 + WINDOW_MS)).toBe(false);
  });

  it("does not consume quota in isAllowed", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: WINDOW_MS });

    for (let i = 0; i < 5; i += 1) {
      expect(limiter.isAllowed("a", 0)).toBe(true);
    }
  });

  it("forgets everything on reset", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: WINDOW_MS });
    limiter.record("a", 0);

    limiter.reset();

    expect(limiter.isAllowed("a", 0)).toBe(true);
  });

  describe("overflow", () => {
    function fullLimiter(): RateLimiter {
      const limiter = createRateLimiter({
        limit: 1,
        windowMs: WINDOW_MS,
        maxKeys: 2,
      });
      limiter.record("a", 0);
      limiter.record("b", 5_000);
      return limiter;
    }

    it("allows a new key without recording it when nothing has expired", () => {
      const limiter = fullLimiter();

      limiter.record("c", 6_000);

      expect(limiter.isAllowed("c", 6_000)).toBe(true);
      // Tracked keys are not evicted to make room.
      expect(limiter.isAllowed("a", 6_000)).toBe(false);
      expect(limiter.isAllowed("b", 6_000)).toBe(false);
    });

    it("prunes expired keys to make room for a new one", () => {
      const limiter = fullLimiter();

      limiter.record("c", WINDOW_MS);

      expect(limiter.isAllowed("c", WINDOW_MS)).toBe(false);
      expect(limiter.isAllowed("b", WINDOW_MS)).toBe(false);
    });

    it("prunes between the periodic prunes when the map is full", () => {
      const limiter = createRateLimiter({
        limit: 1,
        windowMs: WINDOW_MS,
        maxKeys: 2,
      });
      limiter.record("a", 5_000);
      limiter.record("b", WINDOW_MS); // periodic prune; "a" is still live
      limiter.record("c", 15_000); // "a" expired, next periodic prune not due

      expect(limiter.isAllowed("c", 15_000)).toBe(false);
    });
  });

  it("stores only SHA-256 hashes of keys", () => {
    const set = vi.spyOn(Map.prototype, "set");
    const limiter = createRateLimiter({ limit: 1, windowMs: WINDOW_MS });

    limiter.record("+84912345678", 0);

    const storedKeys = set.mock.calls.map(([key]) => key);
    expect(storedKeys).toEqual([
      createHash("sha256").update("+84912345678").digest("hex"),
    ]);
  });

  it("drops expired hashes on a later record, well below maxKeys", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: WINDOW_MS });
    limiter.record("a", WINDOW_MS);
    const remove = vi.spyOn(Map.prototype, "delete");

    limiter.record("b", 2 * WINDOW_MS);

    expect(remove).toHaveBeenCalledExactlyOnceWith(
      createHash("sha256").update("a").digest("hex"),
    );
  });
});
