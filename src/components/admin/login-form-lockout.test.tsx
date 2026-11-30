// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LOGIN_LIMITS } from "@/server/admin/login";
import { LoginForm } from "./login-form";

describe("rate_limited message", () => {
  // KNOWN BUG: the message says to wait 15 minutes (the per-IP window), but the
  // same state is returned for the global limit, which lasts up to 60 minutes
  // (see login-pipeline.test.ts). Once fixed, this test reports "expected to
  // fail": change `it.fails` to `it`.
  it.fails("promises no shorter wait than the longest lockout", async () => {
    const action = vi
      .fn()
      .mockResolvedValue({ status: "rate_limited", username: "owner" });
    const { container } = render(<LoginForm action={action} />);

    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });

    const message = screen.getByRole("alert").textContent ?? "";
    const longest =
      Math.max(LOGIN_LIMITS.ipWindowMs, LOGIN_LIMITS.globalWindowMs) / 60_000;
    const promised = /(\d+) phút/.exec(message)?.[1];
    // No number at all would be fine too.
    expect(Number(promised ?? longest)).toBeGreaterThanOrEqual(longest);
  });
});
