import Link from "next/link";
import { ROLE_LABELS, type StaffRole } from "@/lib/staff";

export interface AccountCardData {
  id: string;
  username: string;
  displayName: string;
  role: StaffRole;
  mustChangePassword: boolean;
  disabled: boolean;
}

const PILL = "rounded-full px-2.5 py-0.5 text-sm font-semibold";

export const ROLE_PILL_CLASSES: Record<StaffRole, string> = {
  admin: "bg-sky-100 text-sky-900",
  collaborator: "bg-indigo-100 text-indigo-900",
  technician: "bg-amber-100 text-amber-900",
};

export function RolePill({ role }: { role: StaffRole }) {
  return (
    <span className={`${PILL} ${ROLE_PILL_CLASSES[role]}`}>
      {ROLE_LABELS[role]}
    </span>
  );
}

/**
 * The name link is stretched over the whole card (::after), so the card is one
 * tap target.
 */
export function AccountCard({
  account,
  isSelf,
}: {
  account: AccountCardData;
  isSelf: boolean;
}) {
  return (
    <li className="relative rounded-card border border-line bg-white p-4 break-words shadow-sm transition-colors has-[h2_a:active]:bg-surface has-[h2_a:hover]:border-brand">
      <h2 className="text-lg leading-snug tracking-normal">
        <Link
          href={`/admin/tai-khoan/${account.id}`}
          className="text-lg font-bold text-ink after:absolute after:inset-0 after:rounded-card"
        >
          {account.displayName}
        </Link>
      </h2>
      <p className="mt-0.5 text-sm text-muted">@{account.username}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <RolePill role={account.role} />
        {account.disabled && (
          <span className={`${PILL} bg-slate-200 text-slate-700`}>Đã khóa</span>
        )}
        {isSelf && <span className={`${PILL} bg-slate-100 text-ink`}>Bạn</span>}
      </div>
      {account.mustChangePassword && (
        <p className="mt-2 text-sm text-amber-800">Chưa đổi mật khẩu</p>
      )}
    </li>
  );
}
