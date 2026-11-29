import { beforeEach, describe, expect, it, vi } from "vitest";
import { BOOKING_INITIAL_STATE } from "@/lib/booking";
import { processBookingSubmission } from "@/server/booking/submit";
import { getServerEnv } from "@/server/env";
import { submitBooking } from "./actions";
import { metadata as bookingMetadata } from "./page";

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7" }),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));
vi.mock("@/server/env", () => ({ getServerEnv: vi.fn() }));
vi.mock("@/server/booking/submit", () => ({
  bookingLimiters: {},
  processBookingSubmission: vi.fn(),
}));

function form() {
  const fd = new FormData();
  fd.set("customerName", "Test Person");
  fd.set("phone", "0912 345 678");
  return fd;
}

beforeEach(() => {
  vi.mocked(getServerEnv).mockReturnValue({
    NODE_ENV: "test",
    DATABASE_URL: "postgres://unused",
    FORM_TOKEN_SECRET: "test-secret-test-secret-test-secret-0",
    TRUSTED_PROXY_HOPS: 1,
  });
  vi.mocked(processBookingSubmission).mockReset();
});

describe("submitBooking", () => {
  it("passes the trusted client IP to the pipeline", async () => {
    vi.mocked(processBookingSubmission).mockResolvedValue({
      ok: false,
      state: { status: "rate_limited", values: {} },
    });

    await expect(submitBooking(BOOKING_INITIAL_STATE, form())).resolves.toEqual(
      { status: "rate_limited", values: {} },
    );
    expect(
      vi.mocked(processBookingSubmission).mock.calls[0]?.[1].clientIp,
    ).toBe("203.0.113.7");
  });

  it.each([true, false])(
    "redirects to the success page when ok (saved: %s)",
    async (saved) => {
      vi.mocked(processBookingSubmission).mockResolvedValue({
        ok: true,
        saved,
      });

      await expect(
        submitBooking(BOOKING_INITIAL_STATE, form()),
      ).rejects.toThrow("redirect:/dat-lich/thanh-cong");
    },
  );

  it("turns any throw into server_error and logs only fixed text", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(getServerEnv).mockImplementation(() => {
      throw new Error("secret detail for Test Person");
    });

    const state = await submitBooking(BOOKING_INITIAL_STATE, form());

    expect(state).toMatchObject({
      status: "server_error",
      values: { customerName: "Test Person", phone: "0912 345 678" },
    });
    expect(log.mock.calls).toEqual([["booking: submit failed"]]);
    log.mockRestore();
  });
});

describe("booking page metadata", () => {
  it("has its own title, description and canonical", () => {
    expect(bookingMetadata.title).toBe("Đặt lịch sửa chữa");
    expect(bookingMetadata.description).toBeTruthy();
    expect(bookingMetadata.alternates?.canonical).toBe("/dat-lich");
  });
});
