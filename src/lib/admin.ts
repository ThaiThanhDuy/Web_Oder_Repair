// Admin types and constants shared by client and server. Keep it isomorphic:
// no Zod and no server-only imports.
import type { RequestStatus } from "./booking";

export const STATUS_LABELS: Record<RequestStatus, string> = {
  new: "Mới",
  contacted: "Đã liên hệ",
  scheduled: "Đã hẹn lịch",
  in_progress: "Đang sửa",
  done: "Hoàn thành",
  cancelled: "Đã hủy",
};

export const OPEN_STATUSES = [
  "new",
  "contacted",
  "scheduled",
  "in_progress",
] as const satisfies readonly RequestStatus[];

export const ADMIN_STATUS_FILTERS = [
  "open",
  "new",
  "contacted",
  "scheduled",
  "in_progress",
  "done",
  "cancelled",
  "all",
] as const;
export type AdminStatusFilter = (typeof ADMIN_STATUS_FILTERS)[number];

export const FILTER_LABELS: Record<AdminStatusFilter, string> = {
  open: "Đang xử lý",
  all: "Tất cả",
  ...STATUS_LABELS,
};

export const ADMIN_PAGE_SIZE = 20;

export const ADMIN_LIMITS = {
  noteMax: 2000,
  usernameMax: 64,
  passwordMax: 128,
} as const;

export type LoginFormState =
  | { status: "idle" }
  | {
      status:
        | "invalid_credentials"
        | "rate_limited"
        | "busy"
        | "unavailable"
        | "server_error";
      username: string;
    };
export const LOGIN_INITIAL_STATE: LoginFormState = { status: "idle" };

export type UpdateValues = { status: string; note: string };

export type UpdateFormState =
  | { status: "idle" }
  | { status: "saved" }
  | { status: "unchanged" }
  | { status: "not_found" }
  | {
      status: "invalid";
      fieldErrors: { note?: string; form?: string };
      values: UpdateValues;
    }
  | { status: "conflict" | "server_error"; values: UpdateValues };
export const UPDATE_INITIAL_STATE: UpdateFormState = { status: "idle" };

/** `assignee` is the select value as sent, so a failed save keeps the choice. */
export type AssignFormState =
  | { status: "idle" | "saved" | "unchanged" | "not_found" }
  | { status: "conflict" | "invalid" | "server_error"; assignee: string };
export const ASSIGN_INITIAL_STATE: AssignFormState = { status: "idle" };

export type ChangePasswordFieldErrors = {
  current?: string;
  next?: string;
  repeat?: string;
};

/** Never holds a password. Success is a redirect, so it has no state. */
export type ChangePasswordFormState =
  | { status: "idle" }
  | { status: "invalid"; fieldErrors: ChangePasswordFieldErrors }
  | { status: "wrong_current" | "rate_limited" | "busy" | "server_error" };
export const CHANGE_PASSWORD_INITIAL_STATE: ChangePasswordFormState = {
  status: "idle",
};
