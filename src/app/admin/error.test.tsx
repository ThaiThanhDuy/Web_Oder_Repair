// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentType } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AdminError from "./error";

afterEach(() => vi.restoreAllMocks());

describe("admin error page", () => {
  it("neither shows nor logs the error, and offers retry and a way back", () => {
    const logs = (["log", "warn", "error"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => {}),
    );
    const retry = vi.fn();
    // Next also passes `error`, which can hold personal data.
    const Page = AdminError as ComponentType<{
      retry: () => void;
      error: Error & { digest?: string };
    }>;
    const error = Object.assign(new Error("Nguyễn Văn An +84912345678"), {
      digest: "digest-123",
    });

    const { container } = render(<Page retry={retry} error={error} />);
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));

    expect(retry).toHaveBeenCalledOnce();
    expect(container.innerHTML).not.toMatch(/Nguyễn|84912345678|digest-123/);
    expect(screen.getByRole("link", { name: "Về danh sách" })).toHaveAttribute(
      "href",
      "/admin",
    );
    for (const log of logs) expect(log).not.toHaveBeenCalled();
  });
});
