"use client";

import { useActionState, useEffect, useRef } from "react";
import type { createAccountAction } from "@/app/admin/tai-khoan/actions";
import {
  CREATE_ACCOUNT_INITIAL_STATE,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  STAFF_LIMITS,
  STAFF_ROLES,
  type StaffRole,
} from "@/lib/staff";
import { TempPasswordNotice } from "./temp-password-notice";

const INPUT =
  "min-h-12 w-full rounded-xl border border-slate-500 bg-white px-4 text-base text-ink focus:border-brand aria-invalid:border-2 aria-invalid:border-danger";

// The native radio stays visible: the choice does not rely on colour alone.
const ROLE_CARD =
  "flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border-2 border-line bg-white p-3 transition-colors duration-150 hover:border-brand/60 has-[:checked]:border-brand has-[:checked]:bg-sky-50";

const ALERTS = {
  server_error: "Không lưu được do lỗi máy chủ. Vui lòng thử lại.",
  not_found: "Không thực hiện được. Vui lòng tải lại trang.",
} as const;

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} className="mt-1 text-sm font-semibold text-danger">
      {message}
    </p>
  ) : null;
}

export function CreateAccountForm({
  action,
}: {
  action: typeof createAccountAction;
}) {
  const [state, formAction, pending] = useActionState(
    action,
    CREATE_ACCOUNT_INITIAL_STATE,
  );
  const alertRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.status !== "idle" && state.status !== "created") {
      alertRef.current?.focus();
    }
  }, [state]);

  if (state.status === "created") {
    return (
      <TempPasswordNotice
        title={`Đã tạo tài khoản @${state.username}.`}
        password={state.tempPassword}
      />
    );
  }

  // React resets the form after an action; the reset restores these defaults:
  // the input that was refused, else the empty form.
  const values = "values" in state ? state.values : undefined;
  const errors = state.status === "invalid" ? state.fieldErrors : {};
  const role: StaffRole = STAFF_ROLES.includes(values?.role as StaffRole)
    ? (values?.role as StaffRole)
    : "technician";
  const alert =
    state.status === "server_error" || state.status === "not_found"
      ? ALERTS[state.status]
      : (errors.form ?? null);
  const keyed = JSON.stringify(values ?? null);

  return (
    <form action={formAction} key={keyed} className="mt-4 space-y-4">
      <div>
        <label
          htmlFor="account-display-name"
          className="mb-1.5 block font-bold"
        >
          Tên hiển thị
        </label>
        <input
          id="account-display-name"
          name="displayName"
          type="text"
          required
          autoComplete="off"
          maxLength={STAFF_LIMITS.displayNameMax}
          defaultValue={values?.displayName ?? ""}
          aria-invalid={errors.displayName ? true : undefined}
          aria-describedby={
            errors.displayName ? "account-display-name-error" : undefined
          }
          className={INPUT}
        />
        <FieldError
          id="account-display-name-error"
          message={errors.displayName}
        />
      </div>

      <div>
        <label htmlFor="account-username" className="mb-1.5 block font-bold">
          Tên đăng nhập
        </label>
        <input
          id="account-username"
          name="username"
          type="text"
          required
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={STAFF_LIMITS.usernameMax}
          defaultValue={values?.username ?? ""}
          aria-invalid={errors.username ? true : undefined}
          aria-describedby={
            errors.username
              ? "account-username-hint account-username-error"
              : "account-username-hint"
          }
          className={INPUT}
        />
        <p id="account-username-hint" className="mt-1 text-sm text-muted">
          3–32 ký tự: chữ thường không dấu, số, dấu chấm, gạch dưới, gạch ngang.
          Không đổi được sau khi tạo.
        </p>
        <FieldError id="account-username-error" message={errors.username} />
      </div>

      <fieldset className="min-w-0">
        <legend className="mb-1.5 font-bold">Vai trò</legend>
        <div className="space-y-2">
          {STAFF_ROLES.map((value) => (
            <label key={value} className={ROLE_CARD}>
              <input
                type="radio"
                name="role"
                value={value}
                required
                defaultChecked={role === value}
                className="mt-0.5 size-5 shrink-0 accent-brand"
              />
              <span>
                <span className="block font-semibold">
                  {ROLE_LABELS[value]}
                </span>
                <span className="block text-sm text-muted">
                  {ROLE_DESCRIPTIONS[value]}
                </span>
              </span>
            </label>
          ))}
        </div>
        <FieldError id="account-role-error" message={errors.role} />
      </fieldset>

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
        {pending ? "Đang tạo…" : "Tạo tài khoản"}
      </button>
    </form>
  );
}
