// Boundary and concurrency cases; the main pipeline cases are in submit.test.ts.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createFormToken } from "@/server/form-token";
import { createRateLimiter } from "@/server/rate-limit";
import { processBookingSubmission, type SubmitDeps } from "./submit";

const SECRET = "unit-test-form-token-secret-0000000000";
const NOW = 1_800_000_000_000;
const MINUTE_MS = 60_000;
const IP = "203.0.113.7";

const VALID = {
  customerName: "Người Thử",
  phone: "0912 345 678",
  address: "12 Phố Thử Nghiệm",
  serviceCategory: "electrical",
  urgency: "urgent",
  preferredTime: "",
  description: "",
  consent: "on",
};

function form(overrides: Record<string, string> = {}): FormData {
  const fd = new FormData();
  const formToken = createFormToken(NOW - 10_000, SECRET);
  const fields = { ...VALID, formToken, website: "", ...overrides };
  for (const [name, value] of Object.entries(fields)) fd.set(name, value);
  return fd;
}

function makeDeps(limits = { ip: 5, phone: 3, global: 50 }) {
  const limiter = (limit: number) =>
    createRateLimiter({ limit, windowMs: 10 * MINUTE_MS });
  return {
    insert: vi.fn<SubmitDeps["insert"]>(async () => ({ id: "fake-id" })),
    secret: SECRET,
    limiters: {
      ip: limiter(limits.ip),
      phone: limiter(limits.phone),
      global: limiter(limits.global),
    },
  };
}

function submit(deps: SubmitDeps, fd = form(), clientIp: string | null = IP) {
  return processBookingSubmission(fd, { nowMs: NOW, clientIp }, deps);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("length boundaries", () => {
  it.each([
    ["customerName", "Lê"],
    ["customerName", "ễ".repeat(80)],
    ["address", "ngõ 5"],
    ["address", "ộ".repeat(200)],
    ["preferredTime", "ờ".repeat(100)],
    ["description", "ự".repeat(1000)],
  ] as const)("saves %s at its limit: %j", async (field, value) => {
    const deps = makeDeps();

    // Padding is trimmed before the length is measured.
    const fd = form({ [field]: `  ${value}  ` });

    await expect(submit(deps, fd)).resolves.toEqual({ ok: true, saved: true });
    expect(deps.insert.mock.calls[0]?.[0][field]).toBe(value);
  });

  it.each([
    ["customerName", "L"],
    ["customerName", "      "],
    ["address", "ngõ5"],
    ["address", "  ab    "],
  ])("rejects %s below its minimum: %j", async (field, value) => {
    const deps = makeDeps();

    const result = await submit(deps, form({ [field]: value }));

    expect(result).toHaveProperty("state.status", "invalid");
    expect(result).toHaveProperty("state.fieldErrors", {
      [field]: expect.any(String),
    });
    expect(deps.insert).not.toHaveBeenCalled();
  });

  it("accepts a 20-character phone after trimming and rejects 21", async () => {
    const atLimit = "+84 (912) 345 - 678."; // 20 characters
    expect(atLimit).toHaveLength(20);
    const deps = makeDeps();

    await expect(
      submit(deps, form({ phone: ` ${atLimit} ` })),
    ).resolves.toEqual({ ok: true, saved: true });
    expect(deps.insert.mock.calls[0]?.[0].phone).toBe("+84912345678");
    await expect(
      submit(deps, form({ phone: `${atLimit}.` })),
    ).resolves.toHaveProperty("state.status", "invalid");
  });
});

describe("quota under concurrency and partial blocks", () => {
  it("lets only 3 of 8 parallel submits for one phone through", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const deps = makeDeps();
    deps.insert.mockImplementation(async () => {
      await gate; // none finishes before all have been rate checked
      return { id: "fake-id" };
    });

    // A different IP each, so only the phone limit applies.
    const pending = Array.from({ length: 8 }, (_, i) =>
      submit(deps, form(), `203.0.113.${i + 1}`),
    );
    release();
    const results = await Promise.all(pending);

    expect(deps.insert).toHaveBeenCalledTimes(3);
    expect(results.filter((result) => result.ok)).toHaveLength(3);
  });

  it.each([
    ["ip", { ip: 1, phone: 1, global: 50 }],
    ["global", { ip: 5, phone: 1, global: 1 }],
  ])(
    "keeps the phone quota when the %s limit blocks",
    async (_name, limits) => {
      const deps = makeDeps(limits);
      await submit(deps, form({ phone: "0900000001" }));
      const record = vi.spyOn(deps.limiters.phone, "record");

      await expect(submit(deps)).resolves.toHaveProperty(
        "state.status",
        "rate_limited",
      );

      expect(record).not.toHaveBeenCalled();
      expect(deps.limiters.phone.isAllowed("+84912345678", NOW)).toBe(true);
    },
  );

  it("does not spend quota on invalid or expired attempts", async () => {
    const deps = makeDeps({ ip: 1, phone: 1, global: 1 });
    const stale = createFormToken(NOW - 3 * 60 * MINUTE_MS, SECRET);
    for (let i = 0; i < 10; i += 1) {
      await submit(deps, form({ consent: "" }));
      await submit(deps, form({ formToken: stale }));
    }

    await expect(submit(deps)).resolves.toEqual({ ok: true, saved: true });
  });
});
