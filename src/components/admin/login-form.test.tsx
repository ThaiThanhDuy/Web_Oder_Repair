// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { loginAction } from "@/app/admin/dang-nhap/actions";
import type { LoginFormState } from "@/lib/admin";
import { LoginForm } from "./login-form";

type Status = Exclude<LoginFormState["status"], "idle">;

function renderForm(action: typeof loginAction = vi.fn()) {
  const { container } = render(<LoginForm action={action} />);
  return {
    form: container.querySelector("form")!,
    username: container.querySelector<HTMLInputElement>(
      'input[name="username"]',
    )!,
    password: container.querySelector<HTMLInputElement>(
      'input[name="password"]',
    )!,
  };
}

async function submit(form: HTMLFormElement) {
  await act(async () => {
    fireEvent.submit(form);
  });
}

describe("LoginForm", () => {
  it("labels both fields and sets the attributes phones rely on", () => {
    const { username, password } = renderForm();

    expect(screen.getByLabelText("Tên đăng nhập")).toBe(username);
    expect(screen.getByLabelText("Mật khẩu")).toBe(password);
    expect(username).toHaveAttribute("autocomplete", "username");
    expect(username).toHaveAttribute("autocapitalize", "none");
    expect(username).toHaveAttribute("autocorrect", "off");
    expect(username).toHaveAttribute("spellcheck", "false");
    expect(password).toHaveAttribute("autocomplete", "current-password");
    expect(password).toHaveAttribute("autocapitalize", "none");
    expect(password).toHaveAttribute("type", "password");
    for (const input of [username, password]) {
      expect(input).toBeRequired();
      expect(input).toHaveClass("text-base", "min-h-12");
    }
    expect(screen.getByRole("button", { name: "Đăng nhập" })).toBeEnabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  // The browser counts maxLength before NFC: it must not cut text that the
  // server would accept.
  it("leaves room for decomposed Vietnamese text", () => {
    const { username, password } = renderForm();

    expect(username).toHaveAttribute("maxlength", "256");
    expect(password).toHaveAttribute("maxlength", "512");
    const decomposed = "ệ".normalize("NFC").repeat(128).normalize("NFD");
    expect(decomposed.length).toBeGreaterThan(128);
    expect(decomposed.length).toBeLessThanOrEqual(password.maxLength);
  });

  it.each<[Status, string]>([
    ["invalid_credentials", "Tên đăng nhập hoặc mật khẩu không đúng."],
    [
      "rate_limited",
      "Có quá nhiều lần đăng nhập sai. Vui lòng thử lại sau, có thể phải chờ tối đa 60 phút.",
    ],
    ["busy", "Hệ thống đang bận. Vui lòng thử lại sau vài giây."],
    [
      "unavailable",
      "Đăng nhập tạm thời không dùng được do lỗi cấu hình máy chủ.",
    ],
    ["server_error", "Không đăng nhập được do lỗi máy chủ. Vui lòng thử lại."],
  ])(
    "shows the %s message, keeps the username, not the password",
    async (status, message) => {
      const { form, username, password } = renderForm(
        vi.fn().mockResolvedValue({ status, username: "chucuahang" }),
      );
      fireEvent.change(username, { target: { value: "chucuahang" } });
      fireEvent.change(password, { target: { value: "not-a-real-password" } });

      await submit(form);

      expect(screen.getByRole("alert")).toHaveTextContent(message);
      expect(username).toHaveValue("chucuahang");
      expect(password).toHaveValue("");
      expect(password).not.toHaveAttribute("value");
    },
  );

  it("disables the submit button while the login runs", async () => {
    const { form } = renderForm(vi.fn(() => new Promise<never>(() => {})));

    await submit(form);

    expect(
      screen.getByRole("button", { name: "Đang đăng nhập…" }),
    ).toBeDisabled();
  });

  it("shows and hides the password", () => {
    const { password } = renderForm();
    const toggle = screen.getByRole("button", { name: "Hiện" });
    expect(toggle).toHaveAttribute("type", "button");
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(toggle).toHaveAttribute("aria-controls", password.id);

    fireEvent.click(toggle);

    expect(password).toHaveAttribute("type", "text");
    expect(toggle).toHaveTextContent("Ẩn");
    expect(toggle).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(toggle);

    expect(password).toHaveAttribute("type", "password");
    expect(toggle).toHaveTextContent("Hiện");
  });

  it("renders the toggle inert in server HTML, the submit button usable", () => {
    const host = document.createElement("div");
    host.innerHTML = renderToString(<LoginForm action={vi.fn()} />);

    expect(host.querySelector('button[type="button"]')).toBeDisabled();
    expect(host.querySelector('button[type="submit"]')).toBeEnabled();
  });
});
