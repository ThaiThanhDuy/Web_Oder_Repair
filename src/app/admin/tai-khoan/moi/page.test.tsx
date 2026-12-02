// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { notFound } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { requirePermission } from "@/server/admin/auth";
import { TEST_SESSION } from "@/server/admin/auth.test-helpers";
import NewAccountPage, { dynamic } from "./page";

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));
vi.mock("@/server/admin/auth", () => ({ requirePermission: vi.fn() }));
vi.mock("@/app/admin/actions", () => ({
  logoutAction: vi.fn(),
  logoutAllAction: vi.fn(),
}));
vi.mock("../actions", () => ({ createAccountAction: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(requirePermission).mockResolvedValue(TEST_SESSION);
});

describe("the new account page", () => {
  it("is dynamic and checks accounts:manage first", async () => {
    render(await NewAccountPage());

    expect(dynamic).toBe("force-dynamic");
    expect(requirePermission).toHaveBeenCalledExactlyOnceWith(
      "accounts:manage",
    );
  });

  it("is a 404 for a role without the permission", async () => {
    vi.mocked(requirePermission).mockImplementation(() => notFound());

    await expect(NewAccountPage()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("renders the heading, back link and the form", async () => {
    render(await NewAccountPage());

    expect(
      screen.getByRole("heading", { level: 1, name: "Thêm tài khoản" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "‹ Tài khoản" })).toHaveAttribute(
      "href",
      "/admin/tai-khoan",
    );
    expect(screen.getByLabelText("Tên hiển thị")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Tạo tài khoản" }),
    ).toBeInTheDocument();
  });
});
