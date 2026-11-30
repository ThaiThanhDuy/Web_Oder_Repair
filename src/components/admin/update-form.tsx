"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import type { updateRequestAction } from "@/app/admin/yeu-cau/[id]/actions";
import { ADMIN_LIMITS, STATUS_LABELS, UPDATE_INITIAL_STATE } from "@/lib/admin";
import { REQUEST_STATUSES } from "@/lib/booking";
import { UpdateAlerts, type StoredValues } from "./update-alerts";

// The native radio stays visible: the selection does not rely on colour alone.
const CHIP =
  "flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border-2 border-line bg-white px-3 py-2 text-sm leading-snug font-semibold transition-colors duration-150 hover:border-brand/60 has-[:checked]:border-brand has-[:checked]:bg-sky-50 has-[:checked]:text-brand-dark";

function SubmitButton() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className="flex min-h-12 w-full cursor-pointer items-center justify-center rounded-full bg-brand px-6 font-bold text-white transition duration-150 hover:bg-brand-dark active:scale-[.98] disabled:cursor-wait disabled:opacity-80"
    >
      {pending ? "Đang lưu…" : "Lưu thay đổi"}
    </button>
  );
}

export function UpdateForm({
  action,
  id,
  version,
  status,
  adminNote,
}: {
  action: typeof updateRequestAction;
  id: string;
  version: string;
} & StoredValues) {
  const [state, formAction] = useActionState(action, UPDATE_INITIAL_STATE);
  const alertsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.status !== "idle") alertsRef.current?.focus();
  }, [state]);

  // React resets the form after an action; the reset restores these defaults:
  // the admin's input if it was not saved, else what is stored.
  const values = "values" in state ? state.values : undefined;
  const selected = values?.status ?? status;
  const noteError =
    state.status === "invalid" ? state.fieldErrors.note : undefined;

  return (
    <form action={formAction} className="mt-3 space-y-4">
      <input type="hidden" name="id" value={id} />
      {/* Always the version of the data on screen, never one from `state`. */}
      <input type="hidden" name="version" value={version} />

      <fieldset className="min-w-0">
        <legend className="mb-1.5 font-bold">Trạng thái</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {REQUEST_STATUSES.map((value) => (
            <label key={value} className={CHIP}>
              <input
                type="radio"
                name="status"
                value={value}
                required
                defaultChecked={selected === value}
                className="size-5 shrink-0 accent-brand"
              />
              {STATUS_LABELS[value]}
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <label htmlFor="update-note" className="block font-bold">
          Ghi chú nội bộ (khách không thấy)
        </label>
        {/* 16px text, so iOS does not zoom in on focus. */}
        <textarea
          id="update-note"
          name="note"
          rows={4}
          maxLength={ADMIN_LIMITS.noteMax}
          defaultValue={values?.note ?? adminNote ?? ""}
          aria-invalid={noteError ? true : undefined}
          aria-describedby={
            noteError
              ? "update-note-hint update-note-error"
              : "update-note-hint"
          }
          className="mt-1.5 block w-full rounded-xl border border-slate-500 bg-white px-4 py-3 text-base text-ink focus:border-brand aria-invalid:border-2 aria-invalid:border-danger"
        />
        <p id="update-note-hint" className="mt-1 text-sm text-muted">
          Tối đa {ADMIN_LIMITS.noteMax} ký tự.
        </p>
        {noteError && (
          <p
            id="update-note-error"
            className="mt-1 text-sm font-semibold text-danger"
          >
            {noteError}
          </p>
        )}
      </div>

      {/* autoFocus does the scrolling when the page is posted without JS. */}
      <div
        ref={alertsRef}
        tabIndex={-1}
        autoFocus={state.status !== "idle"}
        className="scroll-mt-24 rounded-xl empty:hidden"
      >
        <UpdateAlerts state={state} stored={{ status, adminNote }} />
      </div>

      <SubmitButton />
    </form>
  );
}
