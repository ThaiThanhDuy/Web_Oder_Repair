// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { connection } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkFormToken, FORM_MIN_AGE_MS } from "@/server/form-token";
import BookingPage from "./page";

const SECRET = "page-test-form-token-secret-0000000000";
const BUILD_TIME = 1_800_000_000_000;
const REQUEST_TIME = BUILD_TIME + 24 * 60 * 60 * 1000;

vi.mock("next/server", () => ({ connection: vi.fn() }));
vi.mock("@/server/env", () => ({
  getServerEnv: () => ({ FORM_TOKEN_SECRET: SECRET }),
}));

function tokenField(container: HTMLElement): string {
  return container.querySelector<HTMLInputElement>('[name="formToken"]')!.value;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: BUILD_TIME });
  // The request arrives long after the build: only waiting for it gets there.
  vi.mocked(connection).mockImplementation(async () => {
    await Promise.resolve();
    vi.setSystemTime(REQUEST_TIME);
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("/dat-lich", () => {
  it("dates the form token after awaiting the request", async () => {
    const { container } = render(await BookingPage());
    const token = tokenField(container);

    expect(token.startsWith(`${REQUEST_TIME}.`)).toBe(true);
    expect(checkFormToken(token, REQUEST_TIME + FORM_MIN_AGE_MS, SECRET)).toBe(
      "ok",
    );
    expect(container.innerHTML).not.toContain(SECRET);
  });

  it("offers Call and Zalo before the form", async () => {
    const { container } = render(await BookingPage());
    const form = container.querySelector("form")!;

    for (const href of ["tel:+84900000000", "https://zalo.me/0900000000"]) {
      const link = container.querySelector(`a[href="${href}"]`)!;
      expect(
        link.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("form")).toHaveAccessibleName("Thông tin yêu cầu");
  });
});
