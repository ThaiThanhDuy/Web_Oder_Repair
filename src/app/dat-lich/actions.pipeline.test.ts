// The real action, pipeline, limiters and repository. Only the request context,
// the env and the database client are faked.
import { DrizzleQueryError } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BOOKING_INITIAL_STATE } from "@/lib/booking";
import { bookingLimiters } from "@/server/booking/submit";
import { getDb } from "@/server/db/client";
import { repairRequests, requestStatusEvents } from "@/server/db/schema";
import { getServerEnv } from "@/server/env";
import { createFormToken } from "@/server/form-token";
import { submitBooking } from "./actions";

const SECRET = "pipeline-test-form-token-secret-000000";
const NOW = 1_800_000_000_000;
const IP = "203.0.113.99";
const SUCCESS = "redirect:/dat-lich/thanh-cong";

const VALID = {
  customerName: "Zed Canary-Name",
  phone: "0912 345 678",
  address: "77 Canary Address Lane",
  serviceCategory: "plumbing",
  urgency: "scheduled",
  preferredTime: "canary-time",
  description: "canary-description",
  consent: "on",
};
const PERSONAL = [
  VALID.customerName,
  VALID.phone,
  "+84912345678",
  VALID.address,
  VALID.preferredTime,
  VALID.description,
  IP,
];

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": IP }),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));
vi.mock("@/server/env", () => ({ getServerEnv: vi.fn() }));
vi.mock("@/server/db/client", () => ({ getDb: vi.fn() }));

type Row = [table: unknown, values: Record<string, unknown>];

/** Has `transaction` only: a write outside the transaction would throw. */
function fakeDb(rows: Row[]) {
  const tx = {
    insert: (table: unknown) => ({
      values: (values: Record<string, unknown>) => {
        rows.push([table, values]);
        return Object.assign(Promise.resolve(), {
          returning: async () => [{ id: "fake-id" }],
        });
      },
    }),
  };
  return {
    transaction: async (run: (t: typeof tx) => Promise<unknown>) => run(tx),
  } as unknown as ReturnType<typeof getDb>;
}

function failingDb(error: unknown) {
  return {
    transaction: async () => {
      throw error;
    },
  } as unknown as ReturnType<typeof getDb>;
}

function form(overrides: Record<string, string> = {}): FormData {
  const fd = new FormData();
  const formToken = createFormToken(NOW - 10_000, SECRET);
  const fields = { ...VALID, formToken, website: "", ...overrides };
  for (const [name, value] of Object.entries(fields)) fd.set(name, value);
  return fd;
}

function submit(overrides: Record<string, string> = {}) {
  return submitBooking(BOOKING_INITIAL_STATE, form(overrides));
}

function useHops(hops: number) {
  vi.mocked(getServerEnv).mockReturnValue({
    NODE_ENV: "test",
    DATABASE_URL: "postgres://unused",
    FORM_TOKEN_SECRET: SECRET,
    TRUSTED_PROXY_HOPS: hops,
  });
}

let rows: Row[];
let logs: ReturnType<typeof captureConsole>;

function captureConsole() {
  const methods = ["log", "info", "warn", "error", "debug", "trace"] as const;
  const spies = methods.map((method) =>
    vi.spyOn(console, method).mockImplementation(() => {}),
  );
  return () => spies.flatMap((spy) => spy.mock.calls);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  for (const limiter of Object.values(bookingLimiters)) limiter.reset();
  rows = [];
  vi.mocked(getDb).mockReset().mockReturnValue(fakeDb(rows));
  useHops(0);
  logs = captureConsole();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("submitBooking through the real pipeline", () => {
  it("writes the request and its event, then redirects without a query", async () => {
    await expect(submit()).rejects.toThrow(new RegExp(`^${SUCCESS}$`));

    expect(rows).toEqual([
      [
        repairRequests,
        {
          customerName: VALID.customerName,
          phone: "+84912345678",
          address: VALID.address,
          serviceCategory: "plumbing",
          urgency: "scheduled",
          preferredTime: VALID.preferredTime,
          description: VALID.description,
          consentAt: new Date(NOW),
        },
      ],
      [
        requestStatusEvents,
        { requestId: "fake-id", fromStatus: null, toStatus: "new" },
      ],
    ]);
    expect(logs()).toEqual([]);
  });

  it("redirects a honeypot hit without touching the database", async () => {
    await expect(submit({ website: "http://spam.test" })).rejects.toThrow(
      SUCCESS,
    );

    expect(getDb).not.toHaveBeenCalled();
    expect(logs()).toEqual([["booking: honeypot"]]);
  });

  it("rate limits the 4th call for a phone across separate calls", async () => {
    for (let i = 0; i < 3; i += 1) {
      await expect(submit()).rejects.toThrow(SUCCESS);
    }

    await expect(submit()).resolves.toHaveProperty("status", "rate_limited");
    expect(rows).toHaveLength(6);
    expect(logs()).toEqual([]);
  });

  it("ignores X-Forwarded-For when no proxy is trusted", async () => {
    for (let i = 0; i < 7; i += 1) {
      await expect(submit({ phone: `091234560${i}` })).rejects.toThrow(SUCCESS);
    }
  });

  it("applies the per-IP limit behind a trusted proxy", async () => {
    useHops(1);
    for (let i = 0; i < 5; i += 1) {
      await expect(submit({ phone: `091234560${i}` })).rejects.toThrow(SUCCESS);
    }

    await expect(submit({ phone: "0912345609" })).resolves.toHaveProperty(
      "status",
      "rate_limited",
    );
  });

  it.each<[string, Record<string, string>, string]>([
    ["invalid", { consent: "" }, "invalid"],
    ["expired", { formToken: "junk" }, "retry"],
  ])("logs nothing for an %s result", async (_name, overrides, status) => {
    await expect(submit(overrides)).resolves.toHaveProperty("status", status);

    expect(logs()).toEqual([]);
    expect(rows).toEqual([]);
  });

  // pg quotes values in its message and detail; Drizzle's lists every parameter.
  it.each([
    ["a constraint violation", "23505"],
    ["a refused connection", "ECONNREFUSED"],
  ])("logs only the driver code on %s", async (_name, code) => {
    const driverError = Object.assign(new Error(PERSONAL.join(" ")), {
      code,
      detail: PERSONAL.join(" "),
    });
    vi.mocked(getDb).mockReturnValue(
      failingDb(
        new DrizzleQueryError(
          "insert into repair_requests",
          PERSONAL,
          driverError,
        ),
      ),
    );

    const state = await submit();

    expect(state).toMatchObject({
      status: "server_error",
      values: { customerName: VALID.customerName, phone: VALID.phone },
    });
    expect(logs()).toEqual([["booking: insert failed", code]]);
  });

  it("keeps personal data out of the log when the client cannot start", async () => {
    vi.mocked(getDb).mockImplementation(() => {
      throw new Error(PERSONAL.join(" "));
    });

    await expect(submit()).resolves.toHaveProperty("status", "server_error");

    expect(logs()).toEqual([["booking: insert failed", "unknown"]]);
  });
});
