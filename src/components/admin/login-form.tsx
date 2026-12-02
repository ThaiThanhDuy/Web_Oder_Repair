"use client";

import { useActionState, useState, useSyncExternalStore } from "react";
import type { loginAction } from "@/app/admin/dang-nhap/actions";
import {
  ADMIN_LIMITS,
  LOGIN_INITIAL_STATE,
  type LoginFormState,
} from "@/lib/admin";

// HTML maxLength counts raw UTF-16 units, and a keyboard may send decomposed
// Vietnamese: up to 4 units per character. These are the server's raw caps;
// the server enforces the real limits after NFC.
const NFC_MAX_EXPANSION = 4;
const USERNAME_RAW_MAX = ADMIN_LIMITS.usernameMax * NFC_MAX_EXPANSION;
const PASSWORD_RAW_MAX = ADMIN_LIMITS.passwordMax * NFC_MAX_EXPANSION;

const MESSAGES: Record<Exclude<LoginFormState["status"], "idle">, string> = {
  invalid_credentials: "Tên đăng nhập hoặc mật khẩu không đúng.",
  rate_limited:
    "Có quá nhiều lần đăng nhập sai. Vui lòng thử lại sau, có thể phải chờ tối đa 60 phút.",
  busy: "Hệ thống đang bận. Vui lòng thử lại sau vài giây.",
  unavailable: "Đăng nhập tạm thời không dùng được do lỗi cấu hình máy chủ.",
  server_error: "Không đăng nhập được do lỗi máy chủ. Vui lòng thử lại.",
};

// 16px text, so iOS does not zoom in on focus.
const INPUT =
  "min-h-12 w-full rounded-xl border border-line bg-white px-4 text-base text-ink focus:border-brand";

const subscribeNever = () => () => {};

/** False in server HTML and until React has taken over the page. */
function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
}

export function LoginForm({ action }: { action: typeof loginAction }) {
  const [state, formAction, pending] = useActionState(
    action,
    LOGIN_INITIAL_STATE,
  );
  const [showPassword, setShowPassword] = useState(false);
  const hydrated = useHydrated();

  return (
    <form action={formAction} className="mt-4 space-y-4">
      <div>
        <label htmlFor="login-username" className="mb-1.5 block font-bold">
          Tên đăng nhập
        </label>
        {/* React resets the form after an action, back to this default. */}
        <input
          id="login-username"
          name="username"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          maxLength={USERNAME_RAW_MAX}
          defaultValue={state.status === "idle" ? "" : state.username}
          className={INPUT}
        />
      </div>

      <div>
        <label htmlFor="login-password" className="mb-1.5 block font-bold">
          Mật khẩu
        </label>
        <div className="flex gap-2">
          {/* The keyboard must not alter the text while it is shown. */}
          <input
            id="login-password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            maxLength={PASSWORD_RAW_MAX}
            className={INPUT}
          />
          {/* Needs JavaScript, so it is inert until then. */}
          <button
            type="button"
            disabled={!hydrated}
            aria-pressed={showPassword}
            aria-controls="login-password"
            onClick={() => setShowPassword((shown) => !shown)}
            className="min-h-12 min-w-16 shrink-0 cursor-pointer rounded-xl border-2 border-line bg-white px-3 text-sm font-bold text-brand-dark hover:border-brand disabled:cursor-default"
          >
            {showPassword ? "Ẩn" : "Hiện"}
          </button>
        </div>
      </div>

      {state.status !== "idle" && (
        <p
          role="alert"
          className="rounded-xl border-2 border-danger bg-red-50 p-3 font-semibold text-danger"
        >
          {MESSAGES[state.status]}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        aria-busy={pending}
        className="flex min-h-12 w-full cursor-pointer items-center justify-center rounded-full bg-brand px-6 font-bold text-white transition duration-150 hover:bg-brand-dark active:scale-[.98] disabled:cursor-wait disabled:opacity-80"
      >
        {pending ? "Đang đăng nhập…" : "Đăng nhập"}
      </button>
    </form>
  );
}
