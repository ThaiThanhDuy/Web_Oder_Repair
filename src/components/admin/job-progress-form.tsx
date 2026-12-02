"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import type { progressAction } from "@/app/admin/yeu-cau/[id]/actions";
import type { RequestStatus } from "@/lib/booking";
import {
  PROGRESS_INITIAL_STATE,
  TECH_ACTION_LABELS,
  type ProgressFormState,
} from "@/lib/staff";

const BOX = "rounded-xl border-2 p-3";
const ERROR = `${BOX} border-danger bg-red-50 font-semibold text-danger`;
const BUTTON =
  "flex min-h-12 w-full cursor-pointer items-center justify-center rounded-full px-6 font-bold transition duration-150 active:scale-[.98] disabled:cursor-wait disabled:opacity-80";

/** Label and look of the button that moves a job from `from` to `to`. */
function describeMove(from: RequestStatus, to: RequestStatus) {
  if (to === "done") {
    return {
      label: TECH_ACTION_LABELS.done,
      className: "bg-emerald-700 text-white hover:bg-emerald-800",
    };
  }
  if (from === "done") {
    return {
      label: TECH_ACTION_LABELS.reopen,
      className:
        "border-2 border-line bg-white text-brand-dark hover:border-brand hover:bg-surface",
    };
  }
  return {
    label: TECH_ACTION_LABELS.in_progress,
    className: "bg-brand text-white hover:bg-brand-dark",
  };
}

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
      className={`${BUTTON} ${className}`}
    >
      {pending ? "Đang lưu…" : label}
    </button>
  );
}

function Alerts({ state }: { state: ProgressFormState }) {
  switch (state.status) {
    case "idle":
      return null;
    case "saved":
      return (
        <p
          role="status"
          className={`${BOX} border-emerald-600 bg-emerald-50 font-semibold text-emerald-900`}
        >
          Đã cập nhật tiến độ.
        </p>
      );
    case "conflict":
      return (
        <p
          role="alert"
          className={`${BOX} border-amber-500 bg-amber-50 font-semibold text-amber-900`}
        >
          Yêu cầu vừa được cập nhật ở nơi khác. Trạng thái mới nhất đã được tải
          lại.
        </p>
      );
    case "not_allowed":
      return (
        <p role="alert" className={ERROR}>
          Không thể chuyển sang trạng thái này từ trạng thái hiện tại.
        </p>
      );
    case "not_found":
      return (
        <p role="alert" className={ERROR}>
          Việc này không còn được giao cho bạn.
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

/** One button: moves the job from its current status to `to`. */
export function JobProgressForm({
  action,
  id,
  version,
  status,
  to,
}: {
  action: typeof progressAction;
  id: string;
  version: string;
  /** Status on screen; only decides the button's label and look. */
  status: RequestStatus;
  to: RequestStatus;
}) {
  const [state, formAction] = useActionState(action, PROGRESS_INITIAL_STATE);
  const alertsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.status !== "idle") alertsRef.current?.focus();
  }, [state]);

  const { label, className } = describeMove(status, to);

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      {/* Always the version of the data on screen, never one from `state`. */}
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="to" value={to} />

      {/* autoFocus does the scrolling when the page is posted without JS. */}
      <div
        ref={alertsRef}
        tabIndex={-1}
        autoFocus={state.status !== "idle"}
        className="scroll-mt-24 rounded-xl empty:hidden"
      >
        <Alerts state={state} />
      </div>

      <SubmitButton label={label} className={className} />
    </form>
  );
}
