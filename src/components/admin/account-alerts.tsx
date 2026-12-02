export const BOX = "rounded-xl border-2 p-3";
export const ERROR = `${BOX} border-danger bg-red-50 font-semibold text-danger`;
const OK = `${BOX} border-emerald-600 bg-emerald-50 font-semibold text-emerald-900`;
const INFO = `${BOX} border-line bg-surface text-muted`;

export const ACCOUNT_BUTTON =
  "flex min-h-12 w-full cursor-pointer items-center justify-center rounded-full px-6 font-bold transition duration-150 active:scale-[.98] disabled:cursor-wait disabled:opacity-80";

const MESSAGES = {
  saved: ["status", OK, "Đã lưu."],
  unchanged: ["status", INFO, "Không có gì thay đổi."],
  self: [
    "alert",
    ERROR,
    "Bạn không thể làm việc này với tài khoản của chính mình.",
  ],
  last_admin: [
    "alert",
    ERROR,
    "Phải còn ít nhất một quản trị viên đang hoạt động.",
  ],
  not_found: ["alert", ERROR, "Không tìm thấy tài khoản."],
  invalid: ["alert", ERROR, "Hãy đánh dấu “Tôi chắc chắn” rồi bấm lại."],
  server_error: [
    "alert",
    ERROR,
    "Không lưu được do lỗi máy chủ. Vui lòng thử lại.",
  ],
} as const;

export type AccountAlertStatus = keyof typeof MESSAGES;

/** The result of an account action; renders nothing for any other status. */
export function AccountAlert({ status }: { status: string }) {
  if (!Object.hasOwn(MESSAGES, status)) return null;
  const [role, className, text] = MESSAGES[status as AccountAlertStatus];
  return (
    <p role={role} className={className}>
      {text}
    </p>
  );
}
