// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AccountEditState } from "@/lib/staff";
import { AccountEditForm } from "./account-edit-form";

type Action = Parameters<typeof AccountEditForm>[0]["action"];
const ID = "22222222-2222-4222-8222-222222222222";

function setup(result: AccountEditState, isSelf = false) {
  const action = vi.fn<Action>().mockResolvedValue(result);
  const view = render(
    <AccountEditForm
      action={action}
      id={ID}
      displayName="Thợ An"
      role="technician"
      isSelf={isSelf}
    />,
  );
  return { action, ...view };
}

const submit = () =>
  act(async () =>
    screen.getByRole("button", { name: /^(Lưu thay đổi|Đang lưu…)$/ }).click(),
  );

describe("AccountEditForm", () => {
  it("has the hidden id, the stored values and the stored role checked", () => {
    const { container } = setup({ status: "idle" });

    expect(container.querySelector('input[name="id"]')).toHaveValue(ID);
    const name = screen.getByLabelText("Tên hiển thị");
    expect(name).toHaveValue("Thợ An");
    expect(name).toHaveAttribute("name", "displayName");
    expect(name).toHaveAttribute("maxlength", "60");
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(screen.getByRole("radio", { name: /^Thợ/ })).toBeChecked();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("posts the fields to the action", async () => {
    const { action } = setup({ status: "saved" });
    fireEvent.click(screen.getByRole("radio", { name: /^Cộng tác viên/ }));

    await submit();

    const fd = action.mock.calls[0]?.[1];
    expect(fd?.get("id")).toBe(ID);
    expect(fd?.get("displayName")).toBe("Thợ An");
    expect(fd?.get("role")).toBe("collaborator");
  });

  it("shows the role as text with a hidden role for your own account", () => {
    const { container } = setup({ status: "idle" }, true);

    expect(screen.queryByRole("radio")).toBeNull();
    expect(
      screen.getByText("Bạn không thể đổi vai trò của chính mình."),
    ).toBeInTheDocument();
    expect(container.querySelector('input[name="role"]')).toHaveValue(
      "technician",
    );
  });

  it.each([
    ["saved", "status", "Đã lưu."],
    ["unchanged", "status", "Không có gì thay đổi."],
    [
      "self",
      "alert",
      "Bạn không thể làm việc này với tài khoản của chính mình.",
    ],
    [
      "last_admin",
      "alert",
      "Phải còn ít nhất một quản trị viên đang hoạt động.",
    ],
    ["not_found", "alert", "Không tìm thấy tài khoản."],
  ] as const)("shows %s", async (status, role, text) => {
    setup({ status });

    await submit();

    expect(screen.getByRole(role)).toHaveTextContent(text);
  });

  it("shows server_error and keeps the refused input", async () => {
    setup({
      status: "server_error",
      values: { username: "", displayName: "Thợ Bình", role: "collaborator" },
    });

    await submit();

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Không lưu được do lỗi máy chủ. Vui lòng thử lại.",
    );
    expect(screen.getByLabelText("Tên hiển thị")).toHaveValue("Thợ Bình");
    expect(screen.getByRole("radio", { name: /^Cộng tác viên/ })).toBeChecked();
  });

  it("shows field errors under the fields, not the confirm message", async () => {
    setup({
      status: "invalid",
      fieldErrors: { displayName: "Nhập tên hiển thị (tối đa 60 ký tự)." },
      values: { username: "", displayName: "", role: "technician" },
    });

    await submit();

    const name = screen.getByLabelText("Tên hiển thị");
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(
      screen.getByText("Nhập tên hiển thị (tối đa 60 ký tự)."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Tôi chắc chắn/)).toBeNull();
  });

  it("shows a form-level error as an alert", async () => {
    setup({
      status: "invalid",
      fieldErrors: {
        form: "Dữ liệu gửi lên không hợp lệ. Vui lòng tải lại trang.",
      },
      values: { username: "", displayName: "x", role: "technician" },
    });

    await submit();

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Dữ liệu gửi lên không hợp lệ.",
    );
  });
});
