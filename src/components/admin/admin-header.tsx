import Link from "next/link";
import { logoutAction } from "@/app/admin/actions";
import { ROLE_LABELS, type StaffRole } from "@/lib/staff";

export function AdminHeader({
  user,
}: {
  user: { displayName: string; role: StaffRole };
}) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-2">
        {/* min-w-0 lets a long name truncate instead of pushing the button. */}
        <Link href="/admin" className="flex min-h-11 min-w-0 flex-col">
          <span className="font-bold text-ink">Quản trị</span>
          <span className="truncate text-sm text-muted">
            {`${user.displayName} · ${ROLE_LABELS[user.role]}`}
          </span>
        </Link>
        <form action={logoutAction} className="shrink-0">
          <button
            type="submit"
            className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-full border-2 border-line bg-white px-4 text-sm font-bold whitespace-nowrap text-brand-dark transition duration-150 hover:border-brand hover:bg-surface active:scale-[.98]"
          >
            Đăng xuất
          </button>
        </form>
      </div>
    </header>
  );
}
