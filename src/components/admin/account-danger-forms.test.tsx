// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { DisableState, ResetPasswordState } from "@/lib/staff";
import { DisableAccountForm, ResetPasswordForm } from "./account-danger-forms";

const ID = "22222222-2222-4222-8222-222222222222";
type ResetAction = Parameters<typeof ResetPasswordForm>[0]["action"];
type DisableAction = Parameters<typeof DisableAccountForm>[0]["action"];

function setupReset(result: ResetPasswordState) {
  const action = vi.fn<ResetAction>().mockResolvedValue(result);
  const view = render(
    <ResetPasswordForm action={action} id={ID} username="tho.an" />,
  );
  return { action, ...view };
}

function setupDisable(result: DisableState, disabled = false) {
  const action = vi.fn<DisableAction>().mockResolvedValue(result);
  const view = render(
    <DisableAccountForm action={action} id={ID} disabled={disabled} />,
  );
  return { action, ...view };
}

const click = (name: string | RegExp) =>
  act(async () => screen.getByRole("button", { name }).click());

describe("ResetPasswordForm", () => {
  it("has the explanation, hidden id and a required confirm checkbox", () => {
    const { container } = setupReset({ status: "idle" });

    expect(container.querySelector('input[name="id"]')).toHaveValue(ID);
    expect(container.querySelector('input[name="disabled"]')).toBeNull();
    const box = screen.getByLabelText("Tôi chắc chắn");
    expect(box).toHaveAttribute("name", "confirm");
    expect(box).toHaveAttribute("value", "yes");
    expect(box).toBeRequired();
    expect(
      screen.getByText(/Tạo mật khẩu tạm thời mới\. Người dùng bị đăng xuất/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Đặt lại mật khẩu" }),
    ).toBeInTheDocument();
  });

  it("replaces the form with the one-time password, without the add link", async () => {
    const { action } = setupReset({
      status: "reset",
      tempPassword: "k7mq-x2hd-p9wt-c4nr",
    });
    screen.getByLabelText("Tôi chắc chắn").click();

    await click("Đặt lại mật khẩu");

    expect(action.mock.calls[0]?.[1].get("confirm")).toBe("yes");
    expect(screen.getByRole("status")).toHaveTextContent(
      "Đã đặt lại mật khẩu của @tho.an.",
    );
    expect(screen.getByText("k7mq-x2hd-p9wt-c4nr")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Về danh sách tài khoản" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Thêm tài khoản khác" }),
    ).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it.each([
    ["invalid", "Hãy đánh dấu “Tôi chắc chắn” rồi bấm lại."],
    ["self", "Bạn không thể làm việc này với tài khoản của chính mình."],
    ["not_found", "Không tìm thấy tài khoản."],
    ["server_error", "Không lưu được do lỗi máy chủ. Vui lòng thử lại."],
  ] as const)("shows %s", async (status, text) => {
    setupReset({ status });
    // jsdom does not submit a form with an unchecked required checkbox.
    screen.getByLabelText("Tôi chắc chắn").click();

    await click("Đặt lại mật khẩu");

    expect(screen.getByRole("alert")).toHaveTextContent(text);
    expect(screen.queryByText(/chỉ hiện một lần/)).toBeNull();
  });
});

describe("DisableAccountForm", () => {
  it("locks an active account: disabled=1, warning, danger button", () => {
    const { container } = setupDisable({ status: "idle" });

    expect(container.querySelector('input[name="disabled"]')).toHaveValue("1");
    expect(container.querySelector('input[name="id"]')).toHaveValue(ID);
    expect(screen.getByLabelText("Tôi chắc chắn")).toBeRequired();
    expect(
      screen.getByText(/Người dùng bị đăng xuất ngay và không đăng nhập được/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Khóa tài khoản" }).className,
    ).toContain("bg-danger");
  });

  it("unlocks a locked account: disabled=0 and its own text", () => {
    const { container } = setupDisable({ status: "idle" }, true);

    expect(container.querySelector('input[name="disabled"]')).toHaveValue("0");
    expect(
      screen.getByText(
        "Mở khóa để người này đăng nhập lại. Việc cũ không được giao lại.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mở khóa" })).toBeInTheDocument();
  });

  it("posts id, disabled and confirm", async () => {
    const { action } = setupDisable({ status: "saved" });
    screen.getByLabelText("Tôi chắc chắn").click();

    await click("Khóa tài khoản");

    const fd = action.mock.calls[0]?.[1];
    expect(fd?.get("id")).toBe(ID);
    expect(fd?.get("disabled")).toBe("1");
    expect(fd?.get("confirm")).toBe("yes");
    expect(screen.getByRole("status")).toHaveTextContent("Đã lưu.");
  });

  it.each([
    ["unchanged", "status", "Không có gì thay đổi."],
    [
      "last_admin",
      "alert",
      "Phải còn ít nhất một quản trị viên đang hoạt động.",
    ],
    [
      "self",
      "alert",
      "Bạn không thể làm việc này với tài khoản của chính mình.",
    ],
    ["not_found", "alert", "Không tìm thấy tài khoản."],
    ["invalid", "alert", "Hãy đánh dấu “Tôi chắc chắn” rồi bấm lại."],
    [
      "server_error",
      "alert",
      "Không lưu được do lỗi máy chủ. Vui lòng thử lại.",
    ],
  ] as const)("shows %s", async (status, role, text) => {
    setupDisable({ status });
    screen.getByLabelText("Tôi chắc chắn").click();

    await click("Khóa tài khoản");

    expect(screen.getByRole(role)).toHaveTextContent(text);
  });
});
