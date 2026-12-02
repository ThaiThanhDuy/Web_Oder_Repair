import "server-only";
import type { ChangePasswordFieldErrors } from "@/lib/admin";
import { checkPasswordPolicy } from "./password";

// The raw cap is checked before any normalisation, as at login: huge input is
// refused without being normalised. The real limits apply after NFC.
const PASSWORD_RAW_MAX = 512;

const CURRENT_ERROR = "Nhập mật khẩu hiện tại.";
const NEXT_ERROR =
  "Mật khẩu mới phải dài 12–128 ký tự và có ít nhất 6 ký tự khác nhau.";
const SAME_ERROR = "Mật khẩu mới phải khác mật khẩu hiện tại.";
const REPEAT_ERROR = "Hai mật khẩu mới không khớp.";

function text(fd: FormData, name: string): string {
  const value = fd.get(name);
  return typeof value === "string" ? value : "";
}

/**
 * Own password change form (`current`, `next`, `repeat`). Passwords are never
 * trimmed and never returned in an error: the form is not pre-filled.
 */
export function readChangePasswordForm(
  fd: FormData,
):
  | { ok: true; data: { current: string; next: string } }
  | { ok: false; fieldErrors: ChangePasswordFieldErrors } {
  const current = text(fd, "current");
  const next = text(fd, "next");
  const repeat = text(fd, "repeat");
  const fieldErrors: ChangePasswordFieldErrors = {};

  const currentOk = current !== "" && current.length <= PASSWORD_RAW_MAX;
  if (!currentOk) fieldErrors.current = CURRENT_ERROR;

  const nextOk =
    next.length <= PASSWORD_RAW_MAX && checkPasswordPolicy(next) === null;
  if (!nextOk) {
    fieldErrors.next = NEXT_ERROR;
  } else if (currentOk && next.normalize("NFC") === current.normalize("NFC")) {
    fieldErrors.next = SAME_ERROR;
  }

  if (
    repeat.length > PASSWORD_RAW_MAX ||
    next.length > PASSWORD_RAW_MAX ||
    repeat.normalize("NFC") !== next.normalize("NFC")
  ) {
    fieldErrors.repeat = REPEAT_ERROR;
  }

  if (fieldErrors.current || fieldErrors.next || fieldErrors.repeat) {
    return { ok: false, fieldErrors };
  }
  return { ok: true, data: { current, next } };
}
