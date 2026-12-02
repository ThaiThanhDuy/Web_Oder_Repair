// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { changePasswordAction } from "@/app/admin/doi-mat-khau/actions";
import type { ChangePasswordFormState } from "@/lib/admin";
import { ChangePasswordForm } from "./change-password-form";

function renderForm(action: typeof changePasswordAction = vi.fn()) {
  const { container } = render(
    <ChangePasswordForm action={action} username="lan.nguyen" />,
  );
  return container.querySelector("form")!;
}

async function submit(form: HTMLFormElement) {
  await act(async () => {
    fireEvent.submit(form);
  });
}

function stateAction(state: ChangePasswordFormState) {
  return vi
    .fn()
    .mockResolvedValue(state) as unknown as typeof changePasswordAction;
}

describe("ChangePasswordForm", () => {
  it("has three labelled, empty password fields and a hidden username", () => {
    const form = renderForm();

    const current = screen.getByLabelText("Mật khẩu hiện tại");
    const next = screen.getByLabelText("Mật khẩu mới");
    const repeat = screen.getByLabelText("Nhập lại mật khẩu mới");
    expect(current).toHaveAttribute("name", "current");
    expect(next).toHaveAttribute("name", "next");
    expect(repeat).toHaveAttribute("name", "repeat");
    expect(current).toHaveAttribute("autocomplete", "current-password");
    expect(next).toHaveAttribute("autocomplete", "new-password");
    expect(repeat).toHaveAttribute("autocomplete", "new-password");
    for (const input of [current, next, repeat]) {
      expect(input).toHaveAttribute("type", "password");
      expect(input).toHaveAttribute("maxlength", "512");
      expect(input).toBeRequired();
      expect(input).toHaveValue("");
      expect(input).toHaveClass("text-base", "min-h-12");
    }
    expect(screen.getByText("12–128 ký tự, ít nhất 6 ký tự khác nhau.")).toBe(
      document.getElementById(next.getAttribute("aria-describedby")!),
    );
    const username = form.querySelector<HTMLInputElement>(
      'input[autocomplete="username"]',
    )!;
    expect(username).toHaveValue("lan.nguyen");
    expect(username).toHaveAttribute("readonly");
    expect(username).toHaveClass("hidden");
    expect(
      screen.getByRole("button", { name: "Lưu mật khẩu mới" }),
    ).toBeEnabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each([
    ["wrong_current", "Mật khẩu hiện tại không đúng."],
    [
      "rate_limited",
      "Có quá nhiều lần nhập sai. Vui lòng thử lại sau 15 phút.",
    ],
    ["busy", "Hệ thống đang bận. Vui lòng thử lại sau vài giây."],
    ["server_error", "Không lưu được do lỗi máy chủ. Vui lòng thử lại."],
  ] as const)("shows the %s alert", async (status, text) => {
    const form = renderForm(stateAction({ status }));

    await submit(form);

    expect(screen.getByRole("alert")).toHaveTextContent(text);
  });

  it("shows field errors under their fields and keeps the fields empty", async () => {
    const form = renderForm(
      stateAction({
        status: "invalid",
        fieldErrors: {
          current: "Nhập mật khẩu hiện tại.",
          next: "Mật khẩu mới phải khác mật khẩu hiện tại.",
          repeat: "Hai mật khẩu mới không khớp.",
        },
      }),
    );
    fireEvent.change(screen.getByLabelText("Mật khẩu mới"), {
      target: { value: "typed" },
    });

    await submit(form);

    for (const [label, message] of [
      ["Mật khẩu hiện tại", "Nhập mật khẩu hiện tại."],
      ["Mật khẩu mới", "Mật khẩu mới phải khác mật khẩu hiện tại."],
      ["Nhập lại mật khẩu mới", "Hai mật khẩu mới không khớp."],
    ]) {
      const input = screen.getByLabelText(label as string);
      expect(input).toHaveAttribute("aria-invalid", "true");
      expect(
        document.getElementById(
          input.getAttribute("aria-describedby")!.split(" ").pop()!,
        ),
      ).toHaveTextContent(message as string);
      expect(input).toHaveValue("");
    }
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows the pending label and disables the button while saving", async () => {
    let finish: (state: ChangePasswordFormState) => void = () => {};
    const action = vi.fn(
      () => new Promise<ChangePasswordFormState>((r) => (finish = r)),
    ) as unknown as typeof changePasswordAction;
    const form = renderForm(action);

    await submit(form);

    const button = screen.getByRole("button", { name: "Đang lưu…" });
    expect(button).toBeDisabled();
    await act(async () => finish({ status: "busy" }));
    expect(
      screen.getByRole("button", { name: "Lưu mật khẩu mới" }),
    ).toBeEnabled();
  });
});
