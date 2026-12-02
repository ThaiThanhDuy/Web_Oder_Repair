// Staff roles, labels and form states shared by client and server. Keep it
// isomorphic: no Zod and no server-only imports. It is imported by schema.ts,
// so it uses relative imports only (drizzle-kit cannot resolve "@/").
import type { AdminStatusFilter } from "./admin";
import type { RequestStatus } from "./booking";

export const STAFF_ROLES = ["admin", "collaborator", "technician"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const ROLE_LABELS: Record<StaffRole, string> = {
  admin: "Quản trị viên",
  collaborator: "Cộng tác viên",
  technician: "Thợ",
};

export const ROLE_DESCRIPTIONS: Record<StaffRole, string> = {
  admin: "Toàn quyền, kể cả quản lý tài khoản.",
  collaborator:
    "Xem mọi yêu cầu, gọi khách, đổi trạng thái, ghi chú, giao việc.",
  technician: "Chỉ xem việc được giao, gọi khách, cập nhật tiến độ.",
};

/** Status moves a technician may make on a job assigned to them. */
export const TECH_TRANSITIONS: Record<RequestStatus, readonly RequestStatus[]> =
  {
    new: ["in_progress"],
    contacted: ["in_progress"],
    scheduled: ["in_progress"],
    in_progress: ["done"],
    done: ["in_progress"],
    cancelled: [],
  };

export const TECH_ACTION_LABELS = {
  in_progress: "Bắt đầu sửa",
  done: "Đã sửa xong",
  reopen: "Chưa xong, sửa tiếp",
} as const;

/** Done/cancelled jobs stay visible to their technician this many days. */
export const TECH_CLOSED_VISIBLE_DAYS = 3;

export const TECH_STATUS_FILTERS = [
  "open",
  "done",
  "cancelled",
  "all",
] as const satisfies readonly AdminStatusFilter[];

export const STAFF_LIMITS = {
  usernameMin: 3,
  usernameMax: 32,
  displayNameMax: 60,
} as const;

export type AssignFormState =
  | { status: "idle" }
  | { status: "saved" | "unchanged" | "not_found" }
  | { status: "conflict" | "invalid" | "server_error"; assignee: string };
export const ASSIGN_INITIAL_STATE: AssignFormState = { status: "idle" };

export type ProgressFormState =
  | { status: "idle" }
  | {
      status:
        "saved" | "not_found" | "conflict" | "not_allowed" | "server_error";
    };
export const PROGRESS_INITIAL_STATE: ProgressFormState = { status: "idle" };

export type AccountValues = {
  username: string;
  displayName: string;
  role: string;
};
export type AccountFieldErrors = {
  username?: string;
  displayName?: string;
  role?: string;
  form?: string;
};

export type CreateAccountState =
  | { status: "idle" }
  | { status: "created"; username: string; tempPassword: string }
  | {
      status: "invalid";
      fieldErrors: AccountFieldErrors;
      values: AccountValues;
    }
  | { status: "not_found" | "server_error"; values: AccountValues };
export const CREATE_ACCOUNT_INITIAL_STATE: CreateAccountState = {
  status: "idle",
};

export type AccountEditState =
  | {
      status:
        "idle" | "saved" | "unchanged" | "not_found" | "self" | "last_admin";
    }
  | {
      status: "invalid";
      fieldErrors: AccountFieldErrors;
      values: AccountValues;
    }
  | { status: "server_error"; values: AccountValues };
export const ACCOUNT_EDIT_INITIAL_STATE: AccountEditState = { status: "idle" };

export type ResetPasswordState =
  | { status: "idle" | "not_found" | "self" | "invalid" | "server_error" }
  | { status: "reset"; tempPassword: string };
export const RESET_PASSWORD_INITIAL_STATE: ResetPasswordState = {
  status: "idle",
};

export type DisableState = {
  status:
    | "idle"
    | "saved"
    | "unchanged"
    | "not_found"
    | "self"
    | "last_admin"
    | "invalid"
    | "server_error";
};
export const DISABLE_INITIAL_STATE: DisableState = { status: "idle" };

export type ChangePasswordState =
  | {
      status:
        "idle" | "wrong_current" | "rate_limited" | "busy" | "server_error";
    }
  | {
      status: "invalid";
      fieldErrors: { current?: string; next?: string; repeat?: string };
    };
export const CHANGE_PASSWORD_INITIAL_STATE: ChangePasswordState = {
  status: "idle",
};
