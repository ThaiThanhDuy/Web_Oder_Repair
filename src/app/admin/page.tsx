import Link from "next/link";
import { AdminHeader } from "@/components/admin/admin-header";
import { adminListHref, Pagination } from "@/components/admin/pagination";
import { RequestCard } from "@/components/admin/request-card";
import { StatusFilter } from "@/components/admin/status-filter";
import type { AdminStatusFilter } from "@/lib/admin";
import { requireAdmin } from "@/server/admin/auth";
import { requestScope } from "@/server/admin/permissions";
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
}: {
  filter: AdminStatusFilter;
  page: number;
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

function AccountSection() {
  return (
    <section
      aria-labelledby="account-heading"
      className="mt-10 border-t border-line pt-6"
    >
      <h2 id="account-heading" className="text-lg tracking-normal">
        Tài khoản
      </h2>
      <p className="mt-1 text-sm text-muted">
        Đăng xuất trên mọi điện thoại và máy tính đang đăng nhập.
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
  const { filter, page } = parseListParams(await searchParams);
  const [{ items, hasNext }, counts] = await Promise.all([
    listRepairRequests({ filter, page }, scope),
    countRequestsByStatus(scope),
  ]);

  return (
    <>
      <AdminHeader />
      <main className="mx-auto max-w-3xl px-4 pt-4 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        <h1 className="text-2xl">Yêu cầu sửa chữa</h1>
        <div className="mt-2">
          <StatusFilter active={filter} counts={counts} />
        </div>

        {items.length > 0 ? (
          <ul className="mt-4 space-y-3">
            {items.map((request) => (
              <RequestCard key={request.id} request={request} />
            ))}
          </ul>
        ) : (
          <EmptyState filter={filter} page={page} />
        )}

        <Pagination filter={filter} page={page} hasNext={hasNext} />
        <AccountSection />
      </main>
    </>
  );
}
