// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireAdmin } from "@/server/admin/auth";
import { TEST_SESSION } from "@/server/admin/auth.test-helpers";
import ChangePasswordPage, { dynamic } from "./page";

vi.mock("@/server/admin/auth", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/app/admin/actions", () => ({
  logoutAction: vi.fn(),
  logoutAllAction: vi.fn(),
}));
vi.mock("./actions", () => ({ changePasswordAction: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
});

async function renderPage(mustChangePassword: boolean) {
  vi.mocked(requireAdmin).mockResolvedValue({
    ...TEST_SESSION,
    mustChangePassword,
  });
  render(await ChangePasswordPage());
}

describe("the change password page", () => {
  it("is rendered per request and passes the must-change redirect", async () => {
    await renderPage(true);

    expect(dynamic).toBe("force-dynamic");
    expect(requireAdmin).toHaveBeenCalledExactlyOnceWith({
      allowPasswordChange: true,
    });
  });

  it("asks for a new password, with the note and no way back, while must-change", async () => {
    await renderPage(true);

    expect(
      screen.getByRole("heading", { level: 1, name: "Đặt mật khẩu mới" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Bạn đang dùng mật khẩu tạm thời. Hãy đặt mật khẩu mới để tiếp tục.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /Danh sách yêu cầu/ }),
    ).not.toBeInTheDocument();
  });

  it("is a plain change with a back link otherwise", async () => {
    await renderPage(false);

    expect(
      screen.getByRole("heading", { level: 1, name: "Đổi mật khẩu" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/mật khẩu tạm thời/)).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "‹ Danh sách yêu cầu" }),
    ).toHaveAttribute("href", "/admin");
  });

  it("shows the account in the header and a logout button", async () => {
    await renderPage(true);

    expect(
      screen.getByText("Chủ cửa hàng · Quản trị viên"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Đăng xuất" })).toBeEnabled();
  });

  it("renders the form for the signed-in username", async () => {
    await renderPage(true);

    expect(screen.getByLabelText("Mật khẩu hiện tại")).toBeInTheDocument();
    expect(
      document.querySelector<HTMLInputElement>('input[autocomplete="username"]')
        ?.value,
    ).toBe(TEST_SESSION.username);
  });
});
