// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { notFound } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  listStaffAccounts,
  type StaffAccount,
} from "@/server/admin/accounts-repo";
import { requirePermission } from "@/server/admin/auth";
import { TEST_SESSION } from "@/server/admin/auth.test-helpers";
import AccountsPage, { dynamic } from "./page";

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));
vi.mock("@/server/admin/auth", () => ({ requirePermission: vi.fn() }));
vi.mock("@/server/admin/accounts-repo", () => ({
  listStaffAccounts: vi.fn(),
}));
vi.mock("@/app/admin/actions", () => ({
  logoutAction: vi.fn(),
  logoutAllAction: vi.fn(),
}));

const ACCOUNTS: StaffAccount[] = [
  {
    id: TEST_SESSION.accountId,
    username: "chucuahang",
    displayName: "Chủ cửa hàng",
    role: "admin",
    mustChangePassword: false,
    disabled: false,
    createdAt: new Date("2026-11-01T00:00:00Z"),
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    username: "tho.an",
    displayName: "Thợ An",
    role: "technician",
    mustChangePassword: true,
    disabled: false,
    createdAt: new Date("2026-11-02T00:00:00Z"),
  },
  {
    id: "33333333-3333-4333-8333-333333333333",
    username: "cu",
    displayName: "Thợ Cũ",
    role: "collaborator",
    mustChangePassword: false,
    disabled: true,
    createdAt: new Date("2026-11-03T00:00:00Z"),
  },
];

function cards(): [HTMLElement, HTMLElement, HTMLElement] {
  const [self, tech, locked] = screen.getAllByRole("listitem");
  if (!self || !tech || !locked) throw new Error("expected three cards");
  return [self, tech, locked];
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(requirePermission).mockResolvedValue(TEST_SESSION);
  vi.mocked(listStaffAccounts).mockResolvedValue(ACCOUNTS);
});

describe("the accounts page", () => {
  it("is dynamic and checks accounts:manage first", async () => {
    render(await AccountsPage());

    expect(dynamic).toBe("force-dynamic");
    expect(requirePermission).toHaveBeenCalledExactlyOnceWith(
      "accounts:manage",
    );
  });

  it("does not query when the permission is denied", async () => {
    vi.mocked(requirePermission).mockImplementation(() => notFound());

    await expect(AccountsPage()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(listStaffAccounts).not.toHaveBeenCalled();
  });

  it("has the heading, back link and add button", async () => {
    render(await AccountsPage());

    expect(
      screen.getByRole("heading", { level: 1, name: "Tài khoản nhân viên" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "‹ Danh sách yêu cầu" }),
    ).toHaveAttribute("href", "/admin");
    expect(
      screen.getByRole("link", { name: "Thêm tài khoản" }),
    ).toHaveAttribute("href", "/admin/tai-khoan/moi");
  });

  it("lists every account as a card linking to its detail page", async () => {
    render(await AccountsPage());

    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    const [, tech] = cards();
    expect(within(tech).getByRole("link", { name: "Thợ An" })).toHaveAttribute(
      "href",
      "/admin/tai-khoan/22222222-2222-4222-8222-222222222222",
    );
    expect(within(tech).getByText("@tho.an")).toBeInTheDocument();
    expect(within(tech).getByText("Thợ")).toBeInTheDocument();
    expect(within(tech).getByText("Chưa đổi mật khẩu")).toBeInTheDocument();
    expect(within(tech).queryByText("Bạn")).toBeNull();
  });

  it("marks the signed-in account and a locked one", async () => {
    render(await AccountsPage());

    const [self, , locked] = cards();
    expect(within(self).getByText("Bạn")).toBeInTheDocument();
    expect(within(self).getByText("Quản trị viên").className).toContain(
      "bg-sky-100",
    );
    expect(within(self).queryByText("Đã khóa")).toBeNull();
    expect(within(locked).getByText("Đã khóa").className).toContain(
      "bg-slate-200",
    );
    expect(within(locked).getByText("Cộng tác viên").className).toContain(
      "bg-indigo-100",
    );
  });

  it("shows the account in the header", async () => {
    render(await AccountsPage());

    expect(
      screen.getByText("Chủ cửa hàng · Quản trị viên"),
    ).toBeInTheDocument();
  });
});
