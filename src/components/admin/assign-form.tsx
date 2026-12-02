"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import type { assignRequestAction } from "@/app/admin/yeu-cau/[id]/actions";
import { ASSIGN_INITIAL_STATE, type AssignFormState } from "@/lib/admin";

const BOX = "rounded-xl border-2 p-3";
const ERROR = `${BOX} border-danger bg-red-50 font-semibold text-danger`;

export interface Assignee {
  id: string;
  displayName: string;
  disabled: boolean;
}

function SubmitButton() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className="flex min-h-12 w-full cursor-pointer items-center justify-center rounded-full bg-brand px-6 font-bold text-white transition duration-150 hover:bg-brand-dark active:scale-[.98] disabled:cursor-wait disabled:opacity-80"
    >
      {pending ? "Đang lưu…" : "Lưu giao việc"}
    </button>
  );
}

function Alerts({ state }: { state: AssignFormState }) {
  switch (state.status) {
    case "idle":
      return null;
    case "saved":
      return (
        <p
          role="status"
          className={`${BOX} border-emerald-600 bg-emerald-50 font-semibold text-emerald-900`}
        >
          Đã lưu giao việc.
        </p>
      );
    case "unchanged":
      return (
        <p role="status" className={`${BOX} border-line bg-surface text-muted`}>
          Không có gì thay đổi.
        </p>
      );
    case "conflict":
      return (
        <p
          role="alert"
          className={`${BOX} border-amber-500 bg-amber-50 font-semibold text-amber-900`}
        >
          Yêu cầu vừa được cập nhật ở nơi khác. Thông tin mới nhất đã được tải
          lại; kiểm tra rồi lưu lần nữa.
        </p>
      );
    case "invalid":
      return (
        <p role="alert" className={ERROR}>
          Thợ này không còn nhận việc được. Vui lòng chọn lại.
        </p>
      );
    case "not_found":
      return (
        <p role="alert" className={ERROR}>
          Yêu cầu không còn tồn tại.
        </p>
      );
    case "server_error":
      return (
        <p role="alert" className={ERROR}>
          Không lưu được do lỗi máy chủ. Vui lòng thử lại.
        </p>
      );
  }
}

export function AssignForm({
  action,
  id,
  version,
  current,
  technicians,
}: {
  action: typeof assignRequestAction;
  id: string;
  version: string;
  current: Assignee | null;
  technicians: { id: string; displayName: string }[];
}) {
  const [state, formAction] = useActionState(action, ASSIGN_INITIAL_STATE);
  const alertsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.status !== "idle") alertsRef.current?.focus();
  }, [state]);

  // The current assignee may be locked (or no longer a technician): keep them
  // selectable so the form shows the truth.
  const options = technicians.map((t) => ({
    id: t.id,
    label: t.displayName,
  }));
  if (current && !options.some((o) => o.id === current.id)) {
    options.push({
      id: current.id,
      label: current.disabled
        ? `${current.displayName} (đã khóa)`
        : current.displayName,
    });
  }
  // React resets the form after an action; the reset restores this default.
  // A select does not take a changed defaultValue, hence the key below.
  const selected = ("assignee" in state ? state.assignee : null) ?? current?.id;

  return (
    <form action={formAction} className="mt-3 space-y-4">
      <input type="hidden" name="id" value={id} />
      {/* Always the version of the data on screen, never one from `state`. */}
      <input type="hidden" name="version" value={version} />

      <div>
        <label htmlFor="assign-assignee" className="mb-1.5 block font-bold">
          Giao cho thợ
        </label>
        {/* 16px text, so iOS does not zoom in on focus. */}
        <select
          key={selected ?? ""}
          id="assign-assignee"
          name="assignee"
          defaultValue={selected ?? ""}
          className="min-h-12 w-full rounded-xl border border-slate-500 bg-white px-3 text-base text-ink focus:border-brand"
        >
          <option value="">Chưa giao</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      {/* autoFocus does the scrolling when the page is posted without JS. */}
      <div
        ref={alertsRef}
        tabIndex={-1}
        autoFocus={state.status !== "idle"}
        className="scroll-mt-24 rounded-xl empty:hidden"
      >
        <Alerts state={state} />
      </div>

      <SubmitButton />
    </form>
  );
}
