import "server-only";
import { z } from "zod";
import {
  ADMIN_LIMITS,
  ADMIN_STATUS_FILTERS,
  type AdminStatusFilter,
  type UpdateValues,
} from "@/lib/admin";
import { REQUEST_STATUSES, type RequestStatus } from "@/lib/booking";

const MAX_PAGE = 10_000;
const NOTE_ERROR = "Ghi chú tối đa 2000 ký tự.";
const FORM_ERROR = "Dữ liệu gửi lên không hợp lệ. Vui lòng tải lại trang.";

const filterParam = z.enum(ADMIN_STATUS_FILTERS).catch("open");
// Digits only: plain number coercion would also accept "0x10", "1e3" or " 2 ".
const pageParam = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.number().int().min(1).max(MAX_PAGE))
  .catch(1);

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** List query string; anything unexpected falls back to the default. */
export function parseListParams(
  sp: Record<string, string | string[] | undefined>,
  allowed: readonly AdminStatusFilter[] = ADMIN_STATUS_FILTERS,
): { filter: AdminStatusFilter; page: number } {
  const filter = filterParam.parse(first(sp.status));
  return {
    filter: allowed.includes(filter) ? filter : "open",
    page: pageParam.parse(first(sp.page)),
  };
}

const requestId = z.uuid();

/** Check before any query: Postgres logs an invalid uuid literal. */
export function isRequestId(v: string): boolean {
  return requestId.safeParse(v).success;
}

/** LF line breaks, and no control characters other than newline and tab. */
function cleanNote(value: string): string {
  return value
    .replace(/\r\n/g, "\n")
    .replace(/[^\P{Cc}\n\t]/gu, "")
    .trim();
}

const updateSchema = z.object({
  id: requestId,
  status: z.enum(REQUEST_STATUSES),
  // A missing note is rejected, not read as blank: that would erase the note.
  note: z
    .string()
    .overwrite(cleanNote)
    .max(ADMIN_LIMITS.noteMax)
    .transform((value) => value || null),
  version: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/),
});

/** Reads the update form (fields `id`, `status`, `note`, `version`). */
export function readUpdateForm(fd: FormData):
  | {
      ok: true;
      data: {
        id: string;
        status: RequestStatus;
        adminNote: string | null;
        version: string;
      };
    }
  | {
      ok: false;
      fieldErrors: { note?: string; form?: string };
      values: UpdateValues;
    } {
  const parsed = updateSchema.safeParse({
    id: fd.get("id"),
    status: fd.get("status"),
    note: fd.get("note"),
    version: fd.get("version"),
  });
  if (parsed.success) {
    const { note, ...rest } = parsed.data;
    return { ok: true, data: { ...rest, adminNote: note } };
  }

  const fieldErrors: { note?: string; form?: string } = {};
  for (const issue of parsed.error.issues) {
    if (issue.path[0] === "note" && issue.code === "too_big") {
      fieldErrors.note = NOTE_ERROR;
    } else {
      fieldErrors.form = FORM_ERROR;
    }
  }

  // Echoed as submitted, so the admin loses nothing.
  function text(name: string): string {
    const value = fd.get(name);
    return typeof value === "string" ? value : "";
  }
  return {
    ok: false,
    fieldErrors,
    values: { status: text("status"), note: text("note") },
  };
}

const VERSION_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;

/** Reads the assign form (fields `id`, `assignee`, `version`); "" = unassign. */
export function readAssignForm(fd: FormData):
  | {
      ok: true;
      data: { id: string; assigneeId: string | null; version: string };
    }
  | { ok: false; assignee: string } {
  const raw = fd.get("assignee");
  const assignee = typeof raw === "string" ? raw : "";
  const parsed = z
    .object({
      id: requestId,
      assignee: z.union([z.literal(""), z.uuid()]),
      version: z.string().regex(VERSION_PATTERN),
    })
    .safeParse({
      id: fd.get("id"),
      assignee: raw,
      version: fd.get("version"),
    });
  if (!parsed.success) return { ok: false, assignee };
  const { id, version } = parsed.data;
  return {
    ok: true,
    data: { id, assigneeId: parsed.data.assignee || null, version },
  };
}

/** Reads the progress form (fields `id`, `to`, `version`). */
export function readProgressForm(
  fd: FormData,
):
  | { ok: true; data: { id: string; toStatus: RequestStatus; version: string } }
  | { ok: false } {
  const parsed = z
    .object({
      id: requestId,
      to: z.enum(REQUEST_STATUSES),
      version: z.string().regex(VERSION_PATTERN),
    })
    .safeParse({
      id: fd.get("id"),
      to: fd.get("to"),
      version: fd.get("version"),
    });
  if (!parsed.success) return { ok: false };
  const { id, to, version } = parsed.data;
  return { ok: true, data: { id, toStatus: to, version } };
}
