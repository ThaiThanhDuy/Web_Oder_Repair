"use client";

import { useActionState, useEffect, useRef } from "react";
import type { changePasswordAction } from "@/app/admin/doi-mat-khau/actions";
import {
  CHANGE_PASSWORD_INITIAL_STATE,
  type ChangePasswordFormState,
} from "@/lib/admin";

// HTML maxLength counts UTF-16 units; this is the server's raw cap.
const PASSWORD_RAW_MAX = 512;

const ALERTS: Record<
  Exclude<ChangePasswordFormState["status"], "idle" | "invalid">,
  string
> = {
  wrong_current: "Mật khẩu hiện tại không đúng.",
  rate_limited: "Có quá nhiều lần nhập sai. Vui lòng thử lại sau 15 phút.",
  busy: "Hệ thống đang bận. Vui lòng thử lại sau vài giây.",
  server_error: "Không lưu được do lỗi máy chủ. Vui lòng thử lại.",
};

// 16px text, so iOS does not zoom in on focus.
const INPUT =
  "min-h-12 w-full rounded-xl border border-line bg-white px-4 text-base text-ink focus:border-brand aria-invalid:border-2 aria-invalid:border-danger";

function PasswordField({
  id,
  name,
  label,
  autoComplete,
  hint,
  error,
}: {
  id: string;
  name: string;
  label: string;
  autoComplete: "current-password" | "new-password";
  hint?: string;
  error?: string;
}) {
  const describedBy =
    [hint ? `${id}-hint` : "", error ? `${id}-error` : ""]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-bold">
        {label}
      </label>
      {/* Never pre-filled, and the keyboard must not alter the text. */}
      <input
        id={id}
        name={name}
        type="password"
        autoComplete={autoComplete}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        required
        maxLength={PASSWORD_RAW_MAX}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={INPUT}
      />
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p
          id={`${id}-error`}
          className="mt-1 text-sm font-semibold text-danger"
        >
          {error}
        </p>
      )}
    </div>
  );
}

export function ChangePasswordForm({
  action,
  username,
}: {
  action: typeof changePasswordAction;
  username: string;
}) {
  const [state, formAction, pending] = useActionState(
    action,
    CHANGE_PASSWORD_INITIAL_STATE,
  );
  const alertRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.status !== "idle") alertRef.current?.focus();
  }, [state]);

  const errors = state.status === "invalid" ? state.fieldErrors : {};
  const alert =
    state.status !== "idle" && state.status !== "invalid"
      ? ALERTS[state.status]
      : null;

  return (
    <form action={formAction} className="mt-4 space-y-4">
      {/* Lets a password manager file the new password under this username. */}
      <input
        type="text"
        name="username"
        autoComplete="username"
        value={username}
        readOnly
        className="hidden"
      />

      <PasswordField
        id="change-current"
        name="current"
        label="Mật khẩu hiện tại"
        autoComplete="current-password"
        error={errors.current}
      />
      <PasswordField
        id="change-next"
        name="next"
        label="Mật khẩu mới"
        autoComplete="new-password"
        hint="12–128 ký tự, ít nhất 6 ký tự khác nhau."
        error={errors.next}
      />
      <PasswordField
        id="change-repeat"
        name="repeat"
        label="Nhập lại mật khẩu mới"
        autoComplete="new-password"
        error={errors.repeat}
      />

      {/* autoFocus does the scrolling when the page is posted without JS. */}
      <div
        ref={alertRef}
        tabIndex={-1}
        autoFocus={state.status !== "idle"}
        className="scroll-mt-24 empty:hidden"
      >
        {alert && (
          <p
            role="alert"
            className="rounded-xl border-2 border-danger bg-red-50 p-3 font-semibold text-danger"
          >
            {alert}
          </p>
        )}
      </div>

      <button
        type="submit"
        disabled={pending}
        aria-busy={pending}
        className="flex min-h-12 w-full cursor-pointer items-center justify-center rounded-full bg-brand px-6 font-bold text-white transition duration-150 hover:bg-brand-dark active:scale-[.98] disabled:cursor-wait disabled:opacity-80"
      >
        {pending ? "Đang lưu…" : "Lưu mật khẩu mới"}
      </button>
    </form>
  );
}
