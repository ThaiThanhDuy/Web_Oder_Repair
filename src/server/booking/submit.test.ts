import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import type { ServiceCategory, Urgency } from "@/lib/booking";
import { createFormToken, FORM_MIN_AGE_MS } from "@/server/form-token";
import { createRateLimiter } from "@/server/rate-limit";
import type { BookingInput } from "./schema";
import {
  bookingLimiters,
  processBookingSubmission,
  type SubmitDeps,
} from "./submit";

const SECRET = "unit-test-form-token-secret-0000000000";
const NOW = 1_800_000_000_000;
const HOUR_MS = 60 * 60 * 1000;
const NAME = "Nguyễn Văn Thử";

const VALID = {
  customerName: `  ${NAME}  `,
  phone: "0912 345 678",
  address: "12 Phố Thử Nghiệm, Hà Nội",
  serviceCategory: "electrical",
  urgency: "urgent",
  preferredTime: "  ",
  description: " Mất điện tầng 2 ",
  consent: "on",
};
const ECHOED = { ...VALID, consent: true };

function form(
  overrides: Record<string, string | Blob> = {},
  nowMs = NOW,
): FormData {
  const fd = new FormData();
  const formToken = createFormToken(nowMs - 10_000, SECRET);
  const fields = { ...VALID, formToken, website: "", ...overrides };
  for (const [name, value] of Object.entries(fields)) fd.set(name, value);
  return fd;
}

function limiter(limit: number, windowMs: number) {
  const real = createRateLimiter({ limit, windowMs });
  vi.spyOn(real, "isAllowed");
  vi.spyOn(real, "record");
  return real;
}

function makeDeps() {
  return {
    insert: vi.fn<SubmitDeps["insert"]>(async () => ({ id: "fake-id" })),
    secret: SECRET,
    limiters: {
      ip: limiter(5, HOUR_MS / 6),
      phone: limiter(3, HOUR_MS),
      global: limiter(50, HOUR_MS / 6),
    },
  };
}

function submit(
  deps: SubmitDeps,
  fd = form(),
  clientIp: string | null = "203.0.113.7",
  nowMs = NOW,
) {
  return processBookingSubmission(fd, { nowMs, clientIp }, deps);
}

function expectUntouched(deps: ReturnType<typeof makeDeps>) {
  expect(deps.insert).not.toHaveBeenCalled();
  for (const used of Object.values(deps.limiters)) {
    expect(used.isAllowed).not.toHaveBeenCalled();
    expect(used.record).not.toHaveBeenCalled();
  }
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("anti-spam before validation", () => {
  it("fakes success for a filled honeypot, even with a bad token", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const deps = makeDeps();
    const fd = form({ website: "http://spam.test", formToken: "junk" });
    await expect(submit(deps, fd)).resolves.toEqual({ ok: true, saved: false });
    expectUntouched(deps);
    // The exact argument list: nothing submitted is passed.
    expect(warn.mock.calls).toEqual([["booking: honeypot"]]);
  });

  // Replacement issue time: kept when too fast, backdated by the minimum age
  // only for a genuine expired token, and now for any unverified one.
  const tooFast = createFormToken(NOW - 1_000, SECRET);
  const expired = createFormToken(NOW - 2 * HOUR_MS - 1, SECRET);
  const resendable = createFormToken(NOW - FORM_MIN_AGE_MS, SECRET);
  const datedNow = createFormToken(NOW, SECRET);

  it.each([
    ["too_fast", "too_fast", tooFast, tooFast],
    ["expired", "expired", expired, resendable],
    ["tampered", "expired", `${expired}x`, datedNow],
    [
      "foreign expired",
      "expired",
      createFormToken(NOW - 3 * HOUR_MS, `${SECRET}-other`),
      datedNow,
    ],
    [
      "future-dated",
      "expired",
      createFormToken(NOW + 60_001, SECRET),
      datedNow,
    ],
    ["empty", "expired", "", datedNow],
    ["missing", "expired", null, datedNow],
  ])(
    "asks to resend on a %s token",
    async (_case, reason, formToken, replacement) => {
      const deps = makeDeps();
      // Invalid fields too: the token is checked before validation.
      const fd = form({ phone: "abc" });
      if (formToken === null) fd.delete("formToken");
      else fd.set("formToken", formToken);
      const result = await submit(deps, fd);
      expect(result).toEqual({
        ok: false,
        state: {
          status: "retry",
          reason,
          formToken: replacement,
          values: { ...ECHOED, phone: "abc" },
        },
      });
      expectUntouched(deps);
    },
  );
});

describe("validation", () => {
  it("reports exact messages without consuming quota", async () => {
    const deps = makeDeps();
    const fields = {
      customerName: " A ",
      phone: "0112345678",
      address: "ngõ",
      serviceCategory: "gas",
      urgency: "",
      preferredTime: "x".repeat(101),
      description: "x".repeat(1001),
      consent: "yes",
    };
    await expect(submit(deps, form(fields))).resolves.toEqual({
      ok: false,
      state: {
        status: "invalid",
        fieldErrors: {
          customerName: "Vui lòng nhập họ tên (2–80 ký tự)",
          phone: "Số điện thoại chưa đúng (VD: 0912 345 678)",
          address: "Vui lòng nhập địa chỉ (5–200 ký tự)",
          serviceCategory: "Vui lòng chọn loại dịch vụ",
          urgency: "Vui lòng chọn mức độ",
          preferredTime: "Nội dung quá dài",
          description: "Nội dung quá dài",
          consent: "Vui lòng đồng ý để chúng tôi liên hệ",
        },
        values: { ...fields, consent: false },
      },
    });
    expectUntouched(deps);
  });

  it("rejects over-long required fields, including a padded phone", async () => {
    const fd = form({
      customerName: "a".repeat(81),
      address: "a".repeat(201),
      phone: `0912${" ".repeat(20)}345678`,
    });
    const error = expect.any(String);
    await expect(submit(makeDeps(), fd)).resolves.toHaveProperty(
      "state.fieldErrors",
      { customerName: error, phone: error, address: error },
    );
  });

  it("reads non-string entries as empty", async () => {
    const fd = form({ customerName: new Blob(["Tên trong tệp"]) });
    await expect(submit(makeDeps(), fd)).resolves.toMatchObject({
      state: { status: "invalid", values: { customerName: "" } },
    });
  });

  // Also covers the length limit: CRLF counted as two would exceed 1000.
  it("counts a textarea line break as one character", async () => {
    const deps = makeDeps();
    const description = `${"a".repeat(499)}\r\n${"b".repeat(500)}`;
    await submit(deps, form({ description }));
    expect(deps.insert.mock.calls[0]?.[0].description).toHaveLength(1000);
  });
});

describe("saving", () => {
  it("inserts trimmed values with an E.164 phone", async () => {
    const deps = makeDeps();
    await expect(submit(deps)).resolves.toEqual({ ok: true, saved: true });
    expect(deps.insert).toHaveBeenCalledExactlyOnceWith(
      {
        customerName: NAME,
        phone: "+84912345678",
        address: VALID.address,
        serviceCategory: "electrical",
        urgency: "urgent",
        preferredTime: null,
        description: "Mất điện tầng 2",
        consent: true,
      },
      new Date(NOW),
    );
    expectTypeOf<BookingInput>().toEqualTypeOf<{
      customerName: string;
      phone: string;
      address: string;
      serviceCategory: ServiceCategory;
      urgency: Urgency;
      preferredTime: string | null;
      description: string | null;
      consent: true;
    }>();
  });

  it.each([
    ["the code", { code: "23505" }, "23505"],
    ["a socket code", { code: "ECONNREFUSED" }, "ECONNREFUSED"],
    ["unknown without a code", {}, "unknown"],
    ["unknown for free text", { code: `${NAME} +84912345678` }, "unknown"],
  ])("logs only %s on insert failure", async (_case, extra, logged) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const deps = makeDeps();
    deps.insert.mockRejectedValue(
      Object.assign(new Error(`params: ${NAME},+84912345678`), extra),
    );
    await expect(submit(deps)).resolves.toEqual({
      ok: false,
      state: { status: "server_error", values: ECHOED },
    });
    // The exact argument list: no name, phone or error object is passed.
    expect(log.mock.calls).toEqual([["booking: insert failed", logged]]);
  });
});

describe("rate limits", () => {
  const limited = {
    ok: false,
    state: { status: "rate_limited", values: ECHOED },
  };

  it("blocks the 4th request for one phone within an hour", async () => {
    const deps = makeDeps();
    for (const phone of ["0912345678", "+84 912 345 678", "84912345678"]) {
      await expect(submit(deps, form({ phone }))).resolves.toHaveProperty("ok");
    }
    vi.mocked(deps.limiters.ip.record).mockClear();
    vi.mocked(deps.limiters.global.record).mockClear();

    await expect(submit(deps)).resolves.toEqual(limited);
    expect(deps.insert).toHaveBeenCalledTimes(3);
    // A blocked request consumes nothing from the other limiters.
    expect(deps.limiters.ip.record).not.toHaveBeenCalled();
    expect(deps.limiters.global.record).not.toHaveBeenCalled();

    const later = NOW + HOUR_MS;
    await expect(submit(deps, form({}, later), null, later)).resolves.toEqual({
      ok: true,
      saved: true,
    });
  });

  const saved = { ok: true, saved: true };
  // A distinct phone each time, so only the IP limit can apply.
  const fromPhone = (i: number) => form({ phone: `091234560${i}` });

  it("limits each client IP to 5 requests", async () => {
    const deps = makeDeps();
    for (let i = 0; i < 5; i += 1) {
      await expect(submit(deps, fromPhone(i))).resolves.toEqual(saved);
    }
    await expect(submit(deps)).resolves.toEqual(limited);
    await expect(submit(deps, form(), "203.0.113.8")).resolves.toEqual(saved);
  });

  it("shares one quota within an IPv6 /64", async () => {
    const deps = makeDeps();
    const first = "2001:db8:0:1::a";
    const second = "2001:db8:0:1::b";
    for (let i = 0; i < 5; i += 1) {
      const ip = i % 2 === 0 ? first : second;
      await expect(submit(deps, fromPhone(i), ip)).resolves.toEqual(saved);
    }
    for (const ip of [first, second]) {
      await expect(submit(deps, form(), ip)).resolves.toEqual(limited);
    }
    const otherNetwork = "2001:db8:0:2::a";
    await expect(submit(deps, form(), otherNetwork)).resolves.toEqual(saved);
  });

  it("skips the IP limiter when the IP is unknown", async () => {
    const deps = makeDeps();
    await expect(submit(deps, form(), null)).resolves.toHaveProperty("ok");
    expect(deps.limiters.ip.isAllowed).not.toHaveBeenCalled();
    expect(deps.limiters.ip.record).not.toHaveBeenCalled();
    expect(deps.limiters.phone.record).toHaveBeenCalledOnce();
    expect(deps.limiters.global.record).toHaveBeenCalledOnce();
  });

  it.each([
    ["ip", 5, 10],
    ["phone", 3, 60],
    ["global", 50, 10],
  ] as const)("configures the shared %s limiter", (name, limit, minutes) => {
    const shared = bookingLimiters[name];
    shared.reset();
    for (let i = 0; i < limit; i += 1) {
      expect(shared.isAllowed("k", NOW)).toBe(true);
      shared.record("k", NOW);
    }
    expect(shared.isAllowed("k", NOW + minutes * 60_000 - 1)).toBe(false);
    expect(shared.isAllowed("k", NOW + minutes * 60_000)).toBe(true);
    shared.reset();
  });

  it("applies one global limit across phones and IPs", async () => {
    const deps = makeDeps();
    for (let i = 0; i < 50; i += 1) {
      const phone = `09000000${String(i).padStart(2, "0")}`;
      await submit(deps, form({ phone }), null);
    }
    await expect(submit(deps)).resolves.toEqual(limited);
    expect(deps.insert).toHaveBeenCalledTimes(50);
  });
});
