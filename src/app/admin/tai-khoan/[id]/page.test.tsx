// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { notFound } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getStaffAccount,
  type StaffAccount,
} from "@/server/admin/accounts-repo";
import { requirePermission } from "@/server/admin/auth";
import { TEST_SESSION } from "@/server/admin/auth.test-helpers";
import AccountDetailPage, { dynamic } from "./page";

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));
vi.mock("@/server/admin/auth", () => ({ requirePermission: vi.fn() }));
vi.mock("@/server/admin/accounts-repo", () => ({ getStaffAccount: vi.fn() }));
vi.mock("@/app/admin/actions", () => ({
  logoutAction: vi.fn(),
  logoutAllAction: vi.fn(),
}));
vi.mock("../actions", () => ({
  updateAccountAction: vi.fn(),
  resetPasswordAction: vi.fn(),
  setDisabledAction: vi.fn(),
}));

const OTHER_ID = "22222222-2222-4222-8222-222222222222";
const OTHER: StaffAccount = {
  id: OTHER_ID,
  username: "tho.an",
  displayName: "Thợ An",
  role: "technician",
  mustChangePassword: true,
  disabled: false,
  createdAt: new Date("2026-11-02T03:04:00Z"),
};

const render_ = async (id: string) =>
  render(await AccountDetailPage({ params: Promise.resolve({ id }) }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(requirePermission).mockResolvedValue(TEST_SESSION);
  vi.mocked(getStaffAccount).mockResolvedValue(OTHER);
});

describe("the account detail page", () => {
  it("is dynamic and checks accounts:manage first", async () => {
    await render_(OTHER_ID);

    expect(dynamic).toBe("force-dynamic");
    expect(requirePermission).toHaveBeenCalledExactlyOnceWith(
      "accounts:manage",
    );
  });

  it("does not query when the permission is denied", async () => {
    vi.mocked(requirePermission).mockImplementation(() => notFound());

    await expect(
      AccountDetailPage({ params: Promise.resolve({ id: OTHER_ID }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(getStaffAccount).not.toHaveBeenCalled();
  });

  it("answers 404 for a malformed id without a query", async () => {
    await expect(render_("'; --")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(getStaffAccount).not.toHaveBeenCalled();
  });

  it("answers 404 for an unknown account", async () => {
    vi.mocked(getStaffAccount).mockResolvedValue(null);

    await expect(render_(OTHER_ID)).rejects.toThrow("NEXT_NOT_FOUND");
    expect(getStaffAccount).toHaveBeenCalledExactlyOnceWith(OTHER_ID);
  });

  it("shows the summary of another account", async () => {
    await render_(OTHER_ID);

    expect(
      screen.getByRole("heading", { level: 1, name: "Thợ An" }),
    ).toBeInTheDocument();
    expect(screen.getByText("@tho.an")).toBeInTheDocument();
    expect(
      screen
        .getAllByText("Thợ")
        .some((el) => el.className.includes("bg-amber-100")),
    ).toBe(true);
    expect(screen.getByText("Đang hoạt động")).toBeInTheDocument();
    expect(screen.getByText(/^Tạo lúc \d{2}:\d{2} /)).toBeInTheDocument();
    expect(screen.getByText("Chưa đổi mật khẩu")).toBeInTheDocument();
    expect(screen.queryByText("Bạn")).toBeNull();
    expect(screen.getByRole("link", { name: "‹ Tài khoản" })).toHaveAttribute(
      "href",
      "/admin/tai-khoan",
    );
  });

  it("offers edit, reset and lock cards for another account", async () => {
    await render_(OTHER_ID);

    const info = screen.getByRole("region", { name: "Thông tin" });
    expect(within(info).getByLabelText("Tên hiển thị")).toHaveValue("Thợ An");
    expect(within(info).getAllByRole("radio")).toHaveLength(3);
    expect(within(info).getByRole("radio", { name: /^Thợ/ })).toBeChecked();
    expect(
      screen.getByRole("button", { name: "Đặt lại mật khẩu" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Khóa tài khoản" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Đây là tài khoản của bạn.")).toBeNull();
  });

  it("offers unlock instead of lock for a locked account", async () => {
    vi.mocked(getStaffAccount).mockResolvedValue({ ...OTHER, disabled: true });

    await render_(OTHER_ID);

    expect(screen.getByText("Đã khóa")).toBeInTheDocument();
    expect(screen.queryByText("Đang hoạt động")).toBeNull();
    expect(screen.getByRole("button", { name: "Mở khóa" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Khóa tài khoản" })).toBeNull();
  });

  it("shows only the edit form and a password link for your own account", async () => {
    vi.mocked(getStaffAccount).mockResolvedValue({
      ...OTHER,
      id: TEST_SESSION.accountId,
      role: "admin",
      mustChangePassword: false,
    });

    await render_(TEST_SESSION.accountId);

    expect(screen.getByText("Bạn")).toBeInTheDocument();
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    expect(
      screen.getByText("Bạn không thể đổi vai trò của chính mình."),
    ).toBeInTheDocument();
    expect(screen.getByText("Đây là tài khoản của bạn.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Đổi mật khẩu" })).toHaveAttribute(
      "href",
      "/admin/doi-mat-khau",
    );
    expect(
      screen.queryByRole("button", { name: "Đặt lại mật khẩu" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: "Khóa tài khoản" })).toBeNull();
    expect(screen.queryByLabelText("Tôi chắc chắn")).toBeNull();
  });
});
