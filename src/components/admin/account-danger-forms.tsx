"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type {
  resetPasswordAction,
  setDisabledAction,
} from "@/app/admin/tai-khoan/actions";
import {
  DISABLE_INITIAL_STATE,
  RESET_PASSWORD_INITIAL_STATE,
} from "@/lib/staff";
import { ACCOUNT_BUTTON, AccountAlert } from "./account-alerts";
import { TempPasswordNotice } from "./temp-password-notice";

const OUTLINE =
  "border-2 border-line bg-white text-brand-dark hover:border-brand hover:bg-surface";
const DANGER = "bg-danger text-white hover:bg-red-800";

function SubmitButton({
  label,
  className,
}: {
  label: string;
  className: string;
}) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className={`${ACCOUNT_BUTTON} ${className}`}
    >
      {pending ? "Đang xử lý…" : label}
    </button>
  );
}

function ConfirmForm({
  action,
  id,
  status,
  children,
  label,
  className,
  checkboxId,
}: {
  action: (payload: FormData) => void;
  id: string;
  status: string;
  children: ReactNode;
  label: string;
  className: string;
  checkboxId: string;
}) {
  const alertRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (status !== "idle") alertRef.current?.focus();
  }, [status]);

  return (
    <form action={action} className="mt-3 space-y-4">
      <input type="hidden" name="id" value={id} />
      {children}
      <label
        htmlFor={checkboxId}
        className="flex min-h-12 cursor-pointer items-center gap-3 font-semibold"
      >
        <input
          id={checkboxId}
          type="checkbox"
          name="confirm"
          value="yes"
          required
          className="size-6 shrink-0 accent-brand"
        />
        Tôi chắc chắn
      </label>
      {/* autoFocus does the scrolling when the page is posted without JS. */}
      <div
        ref={alertRef}
        tabIndex={-1}
        autoFocus={status !== "idle"}
        className="scroll-mt-24 rounded-xl empty:hidden"
      >
        <AccountAlert status={status} />
      </div>
      <SubmitButton label={label} className={className} />
    </form>
  );
}

export function ResetPasswordForm({
  action,
  id,
  username,
}: {
  action: typeof resetPasswordAction;
  id: string;
  username: string;
}) {
  const [state, formAction] = useActionState(
    action,
    RESET_PASSWORD_INITIAL_STATE,
  );

  if (state.status === "reset") {
    return (
      <TempPasswordNotice
        title={`Đã đặt lại mật khẩu của @${username}.`}
        password={state.tempPassword}
        showAddLink={false}
      />
    );
  }

  return (
    <ConfirmForm
      action={formAction}
      id={id}
      status={state.status}
      label="Đặt lại mật khẩu"
      className={OUTLINE}
      checkboxId="reset-confirm"
    >
      <p>
        Tạo mật khẩu tạm thời mới. Người dùng bị đăng xuất khỏi mọi thiết bị và
        phải đổi mật khẩu khi đăng nhập lại.
      </p>
    </ConfirmForm>
  );
}

export function DisableAccountForm({
  action,
  id,
  disabled,
}: {
  action: typeof setDisabledAction;
  id: string;
  disabled: boolean;
}) {
  const [state, formAction] = useActionState(action, DISABLE_INITIAL_STATE);

  return (
    <ConfirmForm
      action={formAction}
      id={id}
      status={state.status}
      label={disabled ? "Mở khóa" : "Khóa tài khoản"}
      className={disabled ? OUTLINE : DANGER}
      checkboxId="disable-confirm"
    >
      <input type="hidden" name="disabled" value={disabled ? "0" : "1"} />
      <p>
        {disabled
          ? "Mở khóa để người này đăng nhập lại. Việc cũ không được giao lại."
          : "Người dùng bị đăng xuất ngay và không đăng nhập được nữa. Việc chưa xong đang giao cho người này sẽ được bỏ giao để giao lại."}
      </p>
    </ConfirmForm>
  );
}
