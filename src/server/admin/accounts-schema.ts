import "server-only";
import { z } from "zod";
import type { ChangePasswordFieldErrors } from "@/lib/admin";
import {
  STAFF_ROLES,
  type AccountFieldErrors,
  type AccountValues,
  type StaffRole,
} from "@/lib/staff";
import { checkPasswordPolicy } from "./password";
import {
  cleanDisplayName,
  isValidUsername,
  normalizeUsername,
} from "./staff-names";

// The raw cap is checked before any normalisation, as at login: huge input is
// refused without being normalised. The real limits apply after NFC.
const PASSWORD_RAW_MAX = 512;

const CURRENT_ERROR = "Nhập mật khẩu hiện tại.";
const NEXT_ERROR =
  "Mật khẩu mới phải dài 12–128 ký tự và có ít nhất 6 ký tự khác nhau.";
const SAME_ERROR = "Mật khẩu mới phải khác mật khẩu hiện tại.";
const REPEAT_ERROR = "Hai mật khẩu mới không khớp.";

// Raw input is capped before it is normalised; the real limits apply after.
const NAME_RAW_MAX = 512;
// What an invalid form echoes back into its fields.
const ECHO_USERNAME_MAX = 64;
const ECHO_DISPLAY_NAME_MAX = 120;
const ECHO_ROLE_MAX = 32;

const USERNAME_ERROR =
  "Tên đăng nhập dài 3–32 ký tự, chỉ gồm chữ thường không dấu, số, dấu chấm, gạch dưới, gạch ngang.";
const DISPLAY_NAME_ERROR = "Nhập tên hiển thị (tối đa 60 ký tự).";
const FORM_ERROR = "Dữ liệu gửi lên không hợp lệ. Vui lòng tải lại trang.";

const accountId = z.uuid();

/** Check before any query: Postgres logs an invalid uuid literal. */
export function isAccountId(v: string): boolean {
  return accountId.safeParse(v).success;
}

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

type FieldFailure = {
  ok: false;
  fieldErrors: AccountFieldErrors;
  values: AccountValues;
};

function isStaffRole(value: string): value is StaffRole {
  return (STAFF_ROLES as readonly string[]).includes(value);
}

function echoValues(fd: FormData, withUsername: boolean): AccountValues {
  return {
    username: withUsername
      ? text(fd, "username").slice(0, ECHO_USERNAME_MAX)
      : "",
    displayName: text(fd, "displayName").slice(0, ECHO_DISPLAY_NAME_MAX),
    role: text(fd, "role").slice(0, ECHO_ROLE_MAX),
  };
}

function readDisplayName(fd: FormData): string | null {
  const raw = text(fd, "displayName");
  return raw.length > NAME_RAW_MAX ? null : cleanDisplayName(raw);
}

function readUsername(fd: FormData): string | null {
  const raw = text(fd, "username");
  if (raw.length > NAME_RAW_MAX) return null;
  const name = normalizeUsername(raw);
  return isValidUsername(name) ? name : null;
}

function readRole(fd: FormData): StaffRole | null {
  const raw = text(fd, "role");
  return isStaffRole(raw) ? raw : null;
}

/** New account form (`username`, `displayName`, `role`). */
export function readCreateAccountForm(fd: FormData):
  | {
      ok: true;
      data: { username: string; displayName: string; role: StaffRole };
    }
  | FieldFailure {
  const username = readUsername(fd);
  const displayName = readDisplayName(fd);
  const role = readRole(fd);
  const fieldErrors: AccountFieldErrors = {};
  if (username === null) fieldErrors.username = USERNAME_ERROR;
  if (displayName === null) fieldErrors.displayName = DISPLAY_NAME_ERROR;
  if (role === null) fieldErrors.role = FORM_ERROR;
  if (username === null || displayName === null || role === null) {
    return { ok: false, fieldErrors, values: echoValues(fd, true) };
  }
  return { ok: true, data: { username, displayName, role } };
}

/**
 * Edit form (`id`, `displayName`, `role`). The username is not editable and is
 * not read. A bad id is a form error: it does not belong to a field.
 */
export function readAccountEditForm(
  fd: FormData,
):
  | { ok: true; data: { id: string; displayName: string; role: StaffRole } }
  | FieldFailure {
  const id = text(fd, "id");
  const displayName = readDisplayName(fd);
  const role = readRole(fd);
  const fieldErrors: AccountFieldErrors = {};
  if (!isAccountId(id)) fieldErrors.form = FORM_ERROR;
  if (displayName === null) fieldErrors.displayName = DISPLAY_NAME_ERROR;
  if (role === null) fieldErrors.role = FORM_ERROR;
  if (fieldErrors.form || displayName === null || role === null) {
    return { ok: false, fieldErrors, values: echoValues(fd, false) };
  }
  return { ok: true, data: { id, displayName, role } };
}

/**
 * Reset / disable forms: `id` and `confirm` = "yes" are required. The disable
 * form also sends `disabled` = "1" or "0"; any other value is refused, and the
 * field is absent from the reset form.
 */
export function readAccountTargetForm(
  fd: FormData,
): { ok: true; data: { id: string; disabled?: boolean } } | { ok: false } {
  const id = text(fd, "id");
  if (!isAccountId(id) || text(fd, "confirm") !== "yes") return { ok: false };
  if (!fd.has("disabled")) return { ok: true, data: { id } };
  const disabled = text(fd, "disabled");
  if (disabled !== "1" && disabled !== "0") return { ok: false };
  return { ok: true, data: { id, disabled: disabled === "1" } };
}
