"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import type { updateAccountAction } from "@/app/admin/tai-khoan/actions";
import {
  ACCOUNT_EDIT_INITIAL_STATE,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  STAFF_LIMITS,
  STAFF_ROLES,
  type StaffRole,
} from "@/lib/staff";
import { ACCOUNT_BUTTON, AccountAlert, ERROR } from "./account-alerts";

const INPUT =
  "min-h-12 w-full rounded-xl border border-slate-500 bg-white px-4 text-base text-ink focus:border-brand aria-invalid:border-2 aria-invalid:border-danger";

// The native radio stays visible: the choice does not rely on colour alone.
const ROLE_CARD =
  "flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border-2 border-line bg-white p-3 transition-colors duration-150 hover:border-brand/60 has-[:checked]:border-brand has-[:checked]:bg-sky-50";

function SubmitButton() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className={`${ACCOUNT_BUTTON} bg-brand text-white hover:bg-brand-dark`}
    >
      {pending ? "Đang lưu…" : "Lưu thay đổi"}
    </button>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} className="mt-1 text-sm font-semibold text-danger">
      {message}
    </p>
  ) : null;
}

export function AccountEditForm({
  action,
  id,
  displayName,
  role,
  isSelf,
}: {
  action: typeof updateAccountAction;
  id: string;
  displayName: string;
  role: StaffRole;
  isSelf: boolean;
}) {
  const [state, formAction] = useActionState(
    action,
    ACCOUNT_EDIT_INITIAL_STATE,
  );
  const alertRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.status !== "idle") alertRef.current?.focus();
  }, [state]);

  // React resets the form after an action; the reset restores these defaults:
  // the input that was refused, else what is stored.
  const values = "values" in state ? state.values : undefined;
  const errors = state.status === "invalid" ? state.fieldErrors : {};
  const shownRole: StaffRole = STAFF_ROLES.includes(values?.role as StaffRole)
    ? (values?.role as StaffRole)
    : role;
  const keyed = JSON.stringify([values ?? null, displayName, role]);

  return (
    <form action={formAction} key={keyed} className="mt-3 space-y-4">
      <input type="hidden" name="id" value={id} />

      <div>
        <label htmlFor="edit-display-name" className="mb-1.5 block font-bold">
          Tên hiển thị
        </label>
        <input
          id="edit-display-name"
          name="displayName"
          type="text"
          required
          autoComplete="off"
          maxLength={STAFF_LIMITS.displayNameMax}
          defaultValue={values?.displayName ?? displayName}
          aria-invalid={errors.displayName ? true : undefined}
          aria-describedby={
            errors.displayName ? "edit-display-name-error" : undefined
          }
          className={INPUT}
        />
        <FieldError id="edit-display-name-error" message={errors.displayName} />
      </div>

      {isSelf ? (
        <div>
          <p className="mb-1.5 font-bold">Vai trò</p>
          <p>{ROLE_LABELS[role]}</p>
          <p className="mt-1 text-sm text-muted">
            Bạn không thể đổi vai trò của chính mình.
          </p>
          <input type="hidden" name="role" value={role} />
        </div>
      ) : (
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
                  defaultChecked={shownRole === value}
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
          <FieldError id="edit-role-error" message={errors.role} />
        </fieldset>
      )}

      {/* autoFocus does the scrolling when the page is posted without JS. */}
      <div
        ref={alertRef}
        tabIndex={-1}
        autoFocus={state.status !== "idle"}
        className="scroll-mt-24 rounded-xl empty:hidden"
      >
        {errors.form ? (
          <p role="alert" className={ERROR}>
            {errors.form}
          </p>
        ) : (
          // "invalid" is shown on its fields, not as the confirm message.
          state.status !== "invalid" && <AccountAlert status={state.status} />
        )}
      </div>

      <SubmitButton />
    </form>
  );
}
