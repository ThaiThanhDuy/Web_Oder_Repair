import "server-only";
import type { BookingField, BookingFormState } from "@/lib/booking";
import { rateLimitIpKey } from "@/server/client-ip";
import {
  checkFormToken,
  createFormToken,
  FORM_MIN_AGE_MS,
} from "@/server/form-token";
import { createRateLimiter, type RateLimiter } from "@/server/rate-limit";
import type { insertRepairRequest } from "./repository";
import { bookingInputSchema, readBookingForm } from "./schema";

const MINUTE_MS = 60_000;
// The global limiter counts every request under this one key.
const GLOBAL_KEY = "global";
// SQLSTATE ("23505") or socket error ("ECONNREFUSED") shape.
const ERROR_CODE_PATTERN = /^[A-Z0-9_]{1,64}$/;

export type SubmitResult =
  | { ok: true; saved: boolean }
  | { ok: false; state: Exclude<BookingFormState, { status: "idle" }> };

export interface SubmitDeps {
  insert: typeof insertRepairRequest;
  secret: string;
  limiters: { ip: RateLimiter; phone: RateLimiter; global: RateLimiter };
}

/** In memory, so they are per app instance and reset on restart. */
export const bookingLimiters: SubmitDeps["limiters"] = {
  ip: createRateLimiter({ limit: 5, windowMs: 10 * MINUTE_MS }),
  phone: createRateLimiter({ limit: 3, windowMs: 60 * MINUTE_MS }),
  global: createRateLimiter({ limit: 50, windowMs: 10 * MINUTE_MS }),
};

/** Records the submission only if every applicable limiter allows it. */
function consumeQuota(
  limiters: SubmitDeps["limiters"],
  keys: { ip: string | null; phone: string },
  nowMs: number,
): boolean {
  const checks: [RateLimiter, string][] = [
    [limiters.phone, keys.phone],
    [limiters.global, GLOBAL_KEY],
  ];
  if (keys.ip !== null) checks.push([limiters.ip, keys.ip]);

  if (!checks.every(([limiter, key]) => limiter.isAllowed(key, nowMs))) {
    return false;
  }
  for (const [limiter, key] of checks) limiter.record(key, nowMs);
  return true;
}

function toFieldErrors(
  issues: readonly { path: PropertyKey[]; message: string }[],
): Partial<Record<BookingField, string>> {
  const fieldErrors: Partial<Record<BookingField, string>> = {};
  for (const issue of issues) {
    // Every schema issue sits on a top-level booking field.
    fieldErrors[issue.path[0] as BookingField] ??= issue.message;
  }
  return fieldErrors;
}

/** Only the code is safe to log: error messages can contain personal data. */
function logSafeCode(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && ERROR_CODE_PATTERN.test(code)
    ? code
    : "unknown";
}

/**
 * The token for the resend. It takes the token check result, not the UI reason:
 * the UI also reports "invalid" as "expired", but only a token whose signature
 * was verified may be backdated or kept.
 */
function replacementToken(
  check: Exclude<ReturnType<typeof checkFormToken>, "ok">,
  token: string | null,
  nowMs: number,
  secret: string,
): string {
  // Same issue time, so the minimum wait does not start over.
  if (check === "too_fast" && token !== null) return token;
  // A genuine but expired token: the visitor can resend immediately.
  const issuedAtMs = check === "expired" ? nowMs - FORM_MIN_AGE_MS : nowMs;
  return createFormToken(issuedAtMs, secret);
}

/**
 * Anti-spam checks (cheap and personal-data-free first), validation and save.
 * `ok` with `saved: false` is a trapped bot: respond exactly as for success.
 */
export async function processBookingSubmission(
  fd: FormData,
  ctx: { nowMs: number; clientIp: string | null },
  deps: SubmitDeps,
): Promise<SubmitResult> {
  const { raw: values, formToken, honeypot } = readBookingForm(fd);
  if (honeypot !== "") {
    // A fixed string only: nothing submitted may reach the log.
    console.warn("booking: honeypot");
    return { ok: true, saved: false };
  }

  const tokenCheck = checkFormToken(formToken, ctx.nowMs, deps.secret);
  if (tokenCheck !== "ok") {
    return {
      ok: false,
      state: {
        status: "retry",
        reason: tokenCheck === "too_fast" ? "too_fast" : "expired",
        formToken: replacementToken(
          tokenCheck,
          formToken,
          ctx.nowMs,
          deps.secret,
        ),
        values,
      },
    };
  }

  const parsed = bookingInputSchema.safeParse(values);
  if (!parsed.success) {
    const fieldErrors = toFieldErrors(parsed.error.issues);
    return { ok: false, state: { status: "invalid", fieldErrors, values } };
  }

  // No await between check and record, so parallel submits cannot slip through.
  const keys = {
    ip: ctx.clientIp === null ? null : rateLimitIpKey(ctx.clientIp),
    phone: parsed.data.phone,
  };
  if (!consumeQuota(deps.limiters, keys, ctx.nowMs)) {
    return { ok: false, state: { status: "rate_limited", values } };
  }

  try {
    await deps.insert(parsed.data, new Date(ctx.nowMs));
  } catch (error) {
    console.error("booking: insert failed", logSafeCode(error));
    return { ok: false, state: { status: "server_error", values } };
  }
  return { ok: true, saved: true };
}
