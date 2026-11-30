// @vitest-environment jsdom
// The real form driven by the real pipeline, as with JavaScript on: the page
// (and so `initialToken`) is never rendered again between submissions.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { submitBooking } from "@/app/(site)/dat-lich/actions";
import {
  processBookingSubmission,
  type SubmitDeps,
  type SubmitResult,
} from "@/server/booking/submit";
import { createFormToken } from "@/server/form-token";
import { createRateLimiter } from "@/server/rate-limit";
import { BookingForm } from "./booking-form";

const SECRET = "journey-test-form-token-secret-0000000";
const LOADED_AT = 1_800_000_000_000;
const HOUR_MS = 60 * 60 * 1000;
/** Long enough after loading the page for its token to have expired. */
const LATE = LOADED_AT + 3 * HOUR_MS;
const INITIAL_TOKEN = createFormToken(LOADED_AT, SECRET);

function open() {
  let nowMs = LOADED_AT;
  const results: SubmitResult[] = [];
  const limiter = (limit: number) =>
    createRateLimiter({ limit, windowMs: HOUR_MS });
  const deps = {
    insert: vi.fn<SubmitDeps["insert"]>(async () => ({ id: "fake-id" })),
    secret: SECRET,
    limiters: {
      ip: limiter(5),
      phone: limiter(3),
      global: limiter(50),
    },
  };
  const action: typeof submitBooking = async (previous, fd) => {
    const result = await processBookingSubmission(
      fd,
      { nowMs, clientIp: null },
      deps,
    );
    results.push(result);
    // The real action redirects on success; the form then keeps its state.
    return result.ok ? previous : result.state;
  };

  const { container } = render(
    <BookingForm action={action} initialToken={INITIAL_TOKEN} />,
  );
  const control = (selector: string) =>
    container.querySelector<HTMLInputElement>(selector)!;
  const type = (name: string, value: string) =>
    fireEvent.change(control(`#field-${name}`), { target: { value } });

  type("customerName", "Test Person");
  type("phone", "0912 345 678");
  type("address", "1 Test Street");
  fireEvent.click(control('[name="serviceCategory"][value="other"]'));
  fireEvent.click(control("#field-consent"));

  return {
    deps,
    /** Uses up the hourly quota of the typed phone number. */
    exhaustPhoneQuota(at: number) {
      for (let i = 0; i < 3; i += 1) {
        deps.limiters.phone.record("+84912345678", at);
      }
    },
    control,
    type,
    token: () => control('[name="formToken"]').value,
    /** Submits at `at` and returns what the pipeline answered. */
    async send(at: number): Promise<string> {
      nowMs = at;
      await act(async () => {
        fireEvent.submit(container.querySelector("form")!);
      });
      const result = results.at(-1)!;
      if (result.ok) return "ok";
      return result.state.status === "retry"
        ? result.state.reason
        : result.state.status;
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("booking journeys", () => {
  it("too fast, then resend: saved once with the input intact", async () => {
    const page = open();

    await expect(page.send(LOADED_AT + 1_000)).resolves.toBe("too_fast");
    expect(screen.getByRole("button", { name: "Gửi lại" })).toBeEnabled();
    // 3 s after loading the page: the wait did not restart at the first try.
    await expect(page.send(LOADED_AT + 3_000)).resolves.toBe("ok");

    expect(page.deps.insert).toHaveBeenCalledTimes(1);
    expect(page.deps.insert.mock.calls[0]?.[0]).toMatchObject({
      customerName: "Test Person",
      phone: "+84912345678",
      serviceCategory: "other",
      urgency: "urgent",
    });
  });

  it("expired, then an immediate resend: saved with the fresh token", async () => {
    const page = open();

    await expect(page.send(LATE)).resolves.toBe("expired");
    expect(page.token()).toBe(createFormToken(LATE - 3_000, SECRET));
    await expect(page.send(LATE)).resolves.toBe("ok");
  });

  it("bad token: the replacement still enforces the minimum wait", async () => {
    const page = open();
    page.control('[name="formToken"]').value = "junk";

    await expect(page.send(LOADED_AT + 10_000)).resolves.toBe("expired");
    await expect(page.send(LOADED_AT + 11_000)).resolves.toBe("too_fast");
    await expect(page.send(LOADED_AT + 13_000)).resolves.toBe("ok");
  });

  it("invalid, fixed and resent: errors clear and it is saved", async () => {
    const page = open();
    page.type("phone", "123");

    await expect(page.send(LOADED_AT + 10_000)).resolves.toBe("invalid");
    expect(page.control("#field-phone")).toHaveAttribute(
      "aria-invalid",
      "true",
    );

    page.type("phone", "0912345678");
    await expect(page.send(LOADED_AT + 20_000)).resolves.toBe("ok");
  });

  it("keeps a cleared field cleared and an unticked box unticked", async () => {
    const page = open();
    page.type("description", "First text");
    page.type("phone", "123");
    await page.send(LOADED_AT + 10_000);
    expect(page.control("#field-consent")).toBeChecked();
    expect(page.control("#field-description")).toHaveValue("First text");

    page.type("description", "");
    fireEvent.click(page.control("#field-consent"));
    await expect(page.send(LOADED_AT + 20_000)).resolves.toBe("invalid");

    expect(page.control("#field-description")).toHaveValue("");
    expect(page.control("#field-consent")).not.toBeChecked();
  });

  it("replaces field errors with the rate limit alert", async () => {
    const page = open();
    page.exhaustPhoneQuota(LOADED_AT);
    page.type("phone", "123");
    await page.send(LOADED_AT + 10_000);

    page.type("phone", "0912345678");
    await expect(page.send(LOADED_AT + 20_000)).resolves.toBe("rate_limited");

    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Bạn đã gửi nhiều yêu cầu.",
    );
    expect(page.control("#field-phone")).not.toHaveAttribute("aria-invalid");
    expect(document.querySelector('a[href="#field-phone"]')).toBeNull();
    expect(page.control("#field-phone")).toHaveValue("0912345678");
  });
});

describe("after an expired token was replaced", () => {
  /** Expired, then a resend with a typo in the phone number. */
  async function expiredThenInvalid() {
    const page = open();
    await expect(page.send(LATE)).resolves.toBe("expired");
    page.type("phone", "123");
    await expect(page.send(LATE + 10_000)).resolves.toBe("invalid");
    page.type("phone", "0912345678");
    return page;
  }

  /** Expired, then a resend that the database rejects once. */
  async function expiredThenServerError() {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const page = open();
    page.deps.insert.mockRejectedValueOnce({ code: "ECONNREFUSED" });
    await expect(page.send(LATE)).resolves.toBe("expired");
    await expect(page.send(LATE + 10_000)).resolves.toBe("server_error");
    return page;
  }

  /** Expired, then a resend for a phone number that is over its quota. */
  async function expiredThenRateLimited() {
    const page = open();
    page.exhaustPhoneQuota(LATE);
    await expect(page.send(LATE)).resolves.toBe("expired");
    await expect(page.send(LATE + 10_000)).resolves.toBe("rate_limited");
    return page;
  }

  it.each([
    ["invalid", expiredThenInvalid],
    ["server_error", expiredThenServerError],
    ["rate_limited", expiredThenRateLimited],
  ])("reaches %s with the input kept", async (_state, arrange) => {
    const page = await arrange();

    expect(page.control("#field-customerName")).toHaveValue("Test Person");
    expect(screen.getByRole("button", { name: "Gửi yêu cầu" })).toBeEnabled();
  });

  it("BUG: keeps a usable token when the next result is invalid", async () => {
    const page = await expiredThenInvalid();

    expect(page.token()).not.toBe(INITIAL_TOKEN);
  });

  it("BUG: saves the corrected form after an invalid result", async () => {
    const page = await expiredThenInvalid();

    await expect(page.send(LATE + 20_000)).resolves.toBe("ok");
  });

  it("BUG: saves a resend after a server error", async () => {
    const page = await expiredThenServerError();

    await expect(page.send(LATE + 20_000)).resolves.toBe("ok");
  });

  it("BUG: does not report expired again after a rate limit", async () => {
    const page = await expiredThenRateLimited();

    await expect(page.send(LATE + 20_000)).resolves.toBe("rate_limited");
  });

  it("keeps the newest token when it expires more than once", async () => {
    const page = open();
    await expect(page.send(LATE)).resolves.toBe("expired");
    await expect(page.send(LATE + 3 * HOUR_MS)).resolves.toBe("expired");

    page.type("phone", "123");
    await page.send(LATE + 3 * HOUR_MS + 10_000);

    expect(page.token()).toBe(
      createFormToken(LATE + 3 * HOUR_MS - 3_000, SECRET),
    );
  });
});
