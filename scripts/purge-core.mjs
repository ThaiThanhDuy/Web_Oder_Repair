// Retention purge core: argument parsing, the guarded delete and safe error codes.
// This code HARD-DELETES customer data. Plain ESM without dependencies.

/** Not configurable on purpose: a bad env value must never shorten retention. */
export const RETENTION_MONTHS = 24;

/** Bad CLI input (exit 2). */
export class UsageError extends Error {}

/** Requested cutoff is later than the retention floor (exit 2). */
export class GuardError extends Error {}

const CUTOFF_FLAG = "--cutoff=";

// year, month, day, hour, minute, [second, [fraction]], Z | offset hour, minute
const CUTOFF_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:Z|[+-](\d{2}):(\d{2}))$/;

/** @param {string} value */
function isIsoWithZone(value) {
  const match = CUTOFF_PATTERN.exec(value);
  if (!match) return false;
  const [year, month, day, hour, minute, second, zoneHour, zoneMinute] = match
    .slice(1)
    .map((part) => Number(part ?? 0));
  // Day 0 of the next month is the last day of this one. Date.parse is not used
  // because it rolls 02-30 over into March.
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return (
    year >= 1000 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= lastDay &&
    hour <= 23 &&
    minute <= 59 &&
    second <= 59 &&
    zoneHour <= 15 &&
    zoneMinute <= 59
  );
}

/**
 * argv = process.argv.slice(2). Anything not listed here fails closed.
 *
 * Valid: no flags; --dry-run; --repeat; --cutoff=<ISO 8601 with Z or ±hh:mm>
 * (seconds and fraction optional); --dry-run with --cutoff or --repeat.
 *
 * UsageError: unknown flag or positional argument (--dryrun, --dry-run=false,
 * "--cutoff <value>"); repeated flag; empty, unparsable, zone-less, date-only
 * or impossible (2000-02-30) cutoff; --repeat with --cutoff.
 *
 * @param {string[]} argv
 * @returns {{ dryRun: boolean; repeat: boolean; cutoff: string | null }}
 */
export function parsePurgeArgs(argv) {
  let dryRun = false;
  let repeat = false;
  /** @type {string | null} */
  let cutoff = null;

  for (const arg of argv) {
    if (arg === "--dry-run" && !dryRun) {
      dryRun = true;
    } else if (arg === "--repeat" && !repeat) {
      repeat = true;
    } else if (arg.startsWith(CUTOFF_FLAG) && cutoff === null) {
      cutoff = arg.slice(CUTOFF_FLAG.length);
      if (!isIsoWithZone(cutoff)) throw new UsageError("invalid cutoff");
    } else {
      throw new UsageError("unknown or repeated flag");
    }
  }

  if (repeat && cutoff !== null) {
    throw new UsageError("--repeat cannot be combined with --cutoff");
  }
  return { dryRun, repeat, cutoff };
}

// $1 = RETENTION_MONTHS, $2 = requested cutoff or null. now() is the DB clock and
// is fixed for the transaction, so every statement sees the same values.
const FLOOR_SQL = "now() - make_interval(months => $1::int)";
const CUTOFF_SQL = `coalesce($2::timestamptz, ${FLOOR_SQL})`;

const GUARD_QUERY = `
  select ($2::timestamptz is null or $2::timestamptz <= ${FLOOR_SQL}) as allowed,
         ${CUTOFF_SQL} as cutoff`;

const COUNT_QUERY = `
  with doomed as (
    select id from repair_requests where updated_at < ${CUTOFF_SQL} for update
  )
  select (select count(*) from doomed)::int as requests,
         (select count(*) from request_status_events
           where request_id in (select id from doomed))::int as events`;

// Status events go with their request (ON DELETE CASCADE).
const DELETE_QUERY = `delete from repair_requests where updated_at < ${CUTOFF_SQL}`;

/**
 * `client` has query(text, params) (pg Client) and is INSIDE a transaction opened
 * by the caller. Never begins/commits. Deletes nothing when dryRun.
 *
 * @param {{ query: (text: string, params: unknown[]) => Promise<any> }} client
 * @param {{ cutoff: string | null; dryRun: boolean }} options
 * @returns {Promise<{ requests: number; events: number; cutoff: Date }>}
 */
export async function purgeExpired(client, { cutoff, dryRun }) {
  const params = [RETENTION_MONTHS, cutoff];

  const [guard] = (await client.query(GUARD_QUERY, params)).rows;
  // Fails closed: anything but an explicit true stops before any delete.
  if (guard?.allowed !== true) {
    throw new GuardError("cutoff is later than the retention floor");
  }

  const [counts] = (await client.query(COUNT_QUERY, params)).rows;
  let { requests } = counts;
  if (!dryRun) {
    requests = (await client.query(DELETE_QUERY, params)).rowCount;
  }
  return { requests, events: counts.events, cutoff: guard.cutoff };
}

// pg's client-side timeouts have no code. Their fixed messages are matched as a
// whole and replaced by our own constant, so a stuck run is recognisable.
const CLIENT_TIMEOUT_CODES = new Map([
  ["Query read timeout", "CLIENT_QUERY_TIMEOUT"],
  ["timeout expired", "CONNECT_TIMEOUT"],
]);

/**
 * pg/socket code if it is safe to log, a constant for pg's client-side timeouts,
 * else "unknown". Messages are never logged: they can carry secrets or personal
 * data.
 *
 * @param {unknown} error
 * @returns {string}
 */
export function safeErrorCode(error) {
  const { code, message } =
    /** @type {{ code?: unknown; message?: unknown }} */ (error ?? {});
  if (typeof code === "string" && /^[A-Z0-9_]{1,64}$/.test(code)) return code;
  return CLIENT_TIMEOUT_CODES.get(String(message)) ?? "unknown";
}
