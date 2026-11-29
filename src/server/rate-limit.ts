import "server-only";
import { createHash } from "node:crypto";

const DEFAULT_MAX_KEYS = 10_000;

export interface RateLimiter {
  /** Read-only: never consumes quota. */
  isAllowed(key: string, nowMs: number): boolean;
  record(key: string, nowMs: number): void;
  reset(): void;
}

interface Window {
  startMs: number;
  count: number;
}

/** Keys may be phone numbers or IPs, so only their hash is ever held. */
function hashKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/**
 * In-memory fixed window per key, for a single app instance. A key's window
 * starts at its first recorded hit. When `maxKeys` live keys are tracked, new
 * keys stay allowed but are not recorded.
 */
export function createRateLimiter(opts: {
  limit: number;
  windowMs: number;
  maxKeys?: number;
}): RateLimiter {
  const { limit, windowMs, maxKeys = DEFAULT_MAX_KEYS } = opts;
  const windows = new Map<string, Window>();
  let lastPruneMs = 0;

  function isLive(window: Window, nowMs: number): boolean {
    return nowMs - window.startMs < windowMs;
  }

  function pruneExpired(nowMs: number): void {
    for (const [hash, window] of windows) {
      if (!isLive(window, nowMs)) windows.delete(hash);
    }
    lastPruneMs = nowMs;
  }

  return {
    isAllowed(key, nowMs) {
      const window = windows.get(hashKey(key));
      return !window || !isLive(window, nowMs) || window.count < limit;
    },

    record(key, nowMs) {
      // Pruning once per window keeps expired hashes from piling up until
      // the map is full: the privacy policy says they are held temporarily.
      if (nowMs - lastPruneMs >= windowMs) pruneExpired(nowMs);

      const hash = hashKey(key);
      const window = windows.get(hash);
      if (window && isLive(window, nowMs)) {
        window.count += 1;
        return;
      }
      if (!window && windows.size >= maxKeys) {
        pruneExpired(nowMs);
        if (windows.size >= maxKeys) return;
      }
      windows.set(hash, { startMs: nowMs, count: 1 });
    },

    reset() {
      windows.clear();
      lastPruneMs = 0;
    },
  };
}
