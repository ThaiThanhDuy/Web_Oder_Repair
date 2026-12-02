// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { CreateAccountState } from "@/lib/staff";
import { CreateAccountForm } from "./create-account-form";

type Action = Parameters<typeof CreateAccountForm>[0]["action"];

const VALUES = {
  username: "tho.an",
  displayName: "Thợ An",
  role: "collaborator",
};

function setup(result: CreateAccountState) {
  const action = vi.fn<Action>().mockResolvedValue(result);
  const view = render(<CreateAccountForm action={action} />);
  return { action, ...view };
}

// jsdom does not submit a form with empty required fields.
const submit = () => {
  fireEvent.change(screen.getByLabelText("Tên hiển thị"), {
    target: { value: "Thợ An" },
  });
  fireEvent.change(screen.getByLabelText("Tên đăng nhập"), {
    target: { value: "tho.an" },
  });
  return act(async () =>
    screen.getByRole("button", { name: /^(Tạo tài khoản|Đang tạo…)$/ }).click(),
  );
};

describe("CreateAccountForm", () => {
  it("has the fields with the right attributes and technician preselected", () => {
    setup({ status: "idle" });

    const name = screen.getByLabelText("Tên hiển thị");
    expect(name).toHaveAttribute("name", "displayName");
    expect(name).toHaveAttribute("maxlength", "60");
    expect(name).toHaveAttribute("autocomplete", "off");
    const username = screen.getByLabelText("Tên đăng nhập");
    expect(username).toHaveAttribute("name", "username");
    expect(username).toHaveAttribute("maxlength", "32");
    expect(username).toHaveAttribute("autocapitalize", "none");
    expect(username).toHaveAttribute("autocorrect", "off");
    expect(username).toHaveAttribute("spellcheck", "false");
    expect(
      screen.getByText(/Không đổi được sau khi tạo\./),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(screen.getByRole("radio", { name: /^Thợ/ })).toBeChecked();
    expect(
      screen.getByRole("radio", { name: /^Quản trị viên/ }),
    ).not.toBeChecked();
    expect(
      screen.getByText("Toàn quyền, kể cả quản lý tài khoản."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("replaces the form with the one-time notice once created", async () => {
    const { action } = setup({
      status: "created",
      username: "tho.an",
      tempPassword: "k7mq-x2hd-p9wt-c4nr",
    });

    await submit();

    expect(action).toHaveBeenCalledOnce();
    const notice = screen.getByRole("status");
    expect(notice).toHaveTextContent("Đã tạo tài khoản @tho.an.");
    expect(notice).toHaveTextContent("Mật khẩu tạm thời (chỉ hiện một lần):");
    const password = screen.getByText("k7mq-x2hd-p9wt-c4nr");
    expect(password.className).toContain("font-mono");
    expect(password.className).toContain("select-all");
    expect(notice).toHaveTextContent(
      "Khi đăng nhập lần đầu, họ phải đặt mật khẩu mới.",
    );
    expect(
      screen.getByRole("link", { name: "Về danh sách tài khoản" }),
    ).toHaveAttribute("href", "/admin/tai-khoan");
    expect(
      screen.getByRole("link", { name: "Thêm tài khoản khác" }),
    ).toHaveAttribute("href", "/admin/tai-khoan/moi");
    expect(screen.queryByRole("button", { name: "Tạo tài khoản" })).toBeNull();
    expect(screen.queryByLabelText("Tên hiển thị")).toBeNull();
  });

  it("shows field errors and keeps the refused input", async () => {
    setup({
      status: "invalid",
      fieldErrors: { username: "Tên đăng nhập này đã có người dùng." },
      values: VALUES,
    });

    await submit();

    expect(
      screen.getByText("Tên đăng nhập này đã có người dùng."),
    ).toBeVisible();
    expect(screen.getByLabelText("Tên đăng nhập")).toHaveValue("tho.an");
    expect(screen.getByLabelText("Tên đăng nhập")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.getByLabelText("Tên hiển thị")).toHaveValue("Thợ An");
    expect(screen.getByRole("radio", { name: /^Cộng tác viên/ })).toBeChecked();
  });

  it("alerts on a server error and keeps the input", async () => {
    setup({ status: "server_error", values: VALUES });

    await submit();

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Không lưu được do lỗi máy chủ. Vui lòng thử lại.",
    );
    expect(screen.getByLabelText("Tên hiển thị")).toHaveValue("Thợ An");
  });

  it("disables the button and says so while creating", async () => {
    let finish: (s: CreateAccountState) => void = () => {};
    const action = vi.fn<Action>(
      () => new Promise<CreateAccountState>((resolve) => (finish = resolve)),
    );
    render(<CreateAccountForm action={action} />);

    await submit();

    const button = screen.getByRole("button", { name: "Đang tạo…" });
    expect(button).toBeDisabled();
    await act(async () => finish({ status: "server_error", values: VALUES }));
  });
});
