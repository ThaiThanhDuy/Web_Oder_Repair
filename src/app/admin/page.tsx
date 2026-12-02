import Link from "next/link";
import { AdminHeader } from "@/components/admin/admin-header";
import { adminListHref, Pagination } from "@/components/admin/pagination";
import { RequestCard } from "@/components/admin/request-card";
import { StatusFilter } from "@/components/admin/status-filter";
import { ADMIN_STATUS_FILTERS, type AdminStatusFilter } from "@/lib/admin";
import { TECH_STATUS_FILTERS } from "@/lib/staff";
import { requireAdmin } from "@/server/admin/auth";
import { can, requestScope } from "@/server/admin/permissions";
import {
  countRequestsByStatus,
  listRepairRequests,
} from "@/server/admin/requests-repo";
import { parseListParams } from "@/server/admin/requests-schema";
import { logoutAllAction } from "./actions";

export const dynamic = "force-dynamic";

function EmptyState({
  filter,
  page,
  technician,
}: {
  filter: AdminStatusFilter;
  page: number;
  technician: boolean;
}) {
  const beyondEnd = page > 1;
  const link = beyondEnd
    ? { href: adminListHref(filter), label: "Về trang đầu" }
    : filter !== "all"
      ? { href: adminListHref("all"), label: "Xem tất cả" }
      : null;

  return (
    <div className="mt-4 rounded-card border border-line bg-white p-4 py-8 text-center shadow-sm">
      <p className="text-muted">
        {beyondEnd
          ? "Trang này không có yêu cầu."
          : technician
            ? "Chưa có việc nào được giao cho bạn."
            : "Không có yêu cầu nào trong mục này."}
      </p>
      {link && (
        <Link
          href={link.href}
          className="mt-2 inline-flex min-h-11 items-center justify-center px-4 font-bold text-brand underline underline-offset-4"
        >
          {link.label}
        </Link>
      )}
    </div>
  );
}

const ACCOUNT_LINK =
  "inline-flex min-h-11 w-full items-center justify-center rounded-full border-2 border-line bg-white px-4 text-sm font-bold text-brand-dark transition duration-150 hover:border-brand hover:bg-surface active:scale-[.98] sm:w-auto";

function AccountSection({ canManage }: { canManage: boolean }) {
  return (
    <section
      aria-labelledby="account-heading"
      className="mt-10 border-t border-line pt-6"
    >
      <h2 id="account-heading" className="text-lg tracking-normal">
        Tài khoản
      </h2>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <Link href="/admin/doi-mat-khau" className={ACCOUNT_LINK}>
          Đổi mật khẩu
        </Link>
        {canManage && (
          <Link href="/admin/tai-khoan" className={ACCOUNT_LINK}>
            Quản lý tài khoản
          </Link>
        )}
      </div>
      <p className="mt-4 text-sm text-muted">
        Đăng xuất tài khoản này trên mọi điện thoại và máy tính.
      </p>
      <form action={logoutAllAction} className="mt-3">
        <button
          type="submit"
          className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-full border-2 border-line bg-white px-4 text-sm font-bold text-danger transition duration-150 hover:border-danger hover:bg-red-50 active:scale-[.98] sm:w-auto"
        >
          Đăng xuất mọi thiết bị
        </button>
      </form>
    </section>
  );
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireAdmin();
  const scope = requestScope(session);
  const technician = !can(session.role, "requests:read_all");
  const filters = technician ? TECH_STATUS_FILTERS : ADMIN_STATUS_FILTERS;
  const { filter, page } = parseListParams(await searchParams, filters);
  const [{ items, hasNext }, counts] = await Promise.all([
    listRepairRequests({ filter, page }, scope),
    countRequestsByStatus(scope),
  ]);

  return (
    <>
      <AdminHeader user={session} />
      <main className="mx-auto max-w-3xl px-4 pt-4 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        <h1 className="text-2xl">
          {technician ? "Việc được giao" : "Yêu cầu sửa chữa"}
        </h1>
        <div className="mt-2">
          <StatusFilter active={filter} counts={counts} filters={filters} />
        </div>

        {items.length > 0 ? (
          <ul className="mt-4 space-y-3">
            {items.map((request) => (
              <RequestCard
                key={request.id}
                request={request}
                showAssignee={!technician}
              />
            ))}
          </ul>
        ) : (
          <EmptyState filter={filter} page={page} technician={technician} />
        )}

        <Pagination filter={filter} page={page} hasNext={hasNext} />
        <AccountSection canManage={can(session.role, "accounts:manage")} />
      </main>
    </>
  );
}
