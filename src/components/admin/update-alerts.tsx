// Result of the last save. Only update-form.tsx imports this file, so it ships
// with that client component and needs no directive of its own.
import { STATUS_LABELS, type UpdateFormState } from "@/lib/admin";
import type { RequestStatus } from "@/lib/booking";

const BOX = "rounded-xl border-2 p-3";
const ERROR = `${BOX} border-danger bg-red-50 font-semibold text-danger`;

export interface StoredValues {
  status: RequestStatus;
  adminNote: string | null;
}

/**
 * The form keeps the admin's input after a conflict, so the stored values are
 * listed here: otherwise a note saved elsewhere could be overwritten unseen.
 */
function ConflictAlert({ stored }: { stored: StoredValues }) {
  return (
    <div
      role="alert"
      className={`${BOX} border-amber-500 bg-amber-50 text-amber-900`}
    >
      <p className="font-semibold">
        Yêu cầu vừa được cập nhật ở nơi khác. Thông tin mới nhất đã được tải
        lại; kiểm tra rồi bấm Lưu lần nữa.
      </p>
      <dl className="mt-2 border-t border-amber-300 pt-2 text-sm">
        <div>
          <dt className="inline">Trạng thái đang lưu: </dt>
          <dd className="inline font-bold">{STATUS_LABELS[stored.status]}</dd>
        </div>
        <div className="mt-1">
          <dt>Ghi chú đang lưu:</dt>
          {/* Capped, so a long note cannot push the save button far away. */}
          <dd className="max-h-32 overflow-y-auto font-bold break-words whitespace-pre-wrap">
            {stored.adminNote ?? "—"}
          </dd>
        </div>
      </dl>
    </div>
  );
}

export function UpdateAlerts({
  state,
  stored,
}: {
  state: UpdateFormState;
  stored: StoredValues;
}) {
  switch (state.status) {
    case "idle":
      return null;
    case "saved":
      return (
        <p
          role="status"
          className={`${BOX} border-emerald-600 bg-emerald-50 font-semibold text-emerald-900`}
        >
          Đã lưu thay đổi.
        </p>
      );
    case "unchanged":
      return (
        <p role="status" className={`${BOX} border-line bg-surface text-muted`}>
          Không có gì thay đổi.
        </p>
      );
    case "conflict":
      return <ConflictAlert stored={stored} />;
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
    case "invalid":
      // A note error is shown under the note itself.
      return state.fieldErrors.form ? (
        <p role="alert" className={ERROR}>
          {state.fieldErrors.form}
        </p>
      ) : null;
  }
}
