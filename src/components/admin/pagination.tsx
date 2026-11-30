import Link from "next/link";
import type { AdminStatusFilter } from "@/lib/admin";

/** List URL; the defaults (filter "open", page 1) are left out. */
export function adminListHref(filter: AdminStatusFilter, page = 1): string {
  const params = new URLSearchParams();
  if (filter !== "open") params.set("status", filter);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/admin?${query}` : "/admin";
}

// Compact enough for both buttons and the page number to share a 320 px row.
const PAGE_LINK =
  "inline-flex min-h-11 items-center justify-center rounded-full border-2 border-line bg-white px-2 text-sm font-bold whitespace-nowrap text-brand-dark transition duration-150 hover:border-brand hover:bg-surface active:scale-[.98]";

export function Pagination({
  filter,
  page,
  hasNext,
}: {
  filter: AdminStatusFilter;
  page: number;
  hasNext: boolean;
}) {
  if (page <= 1 && !hasNext) return null;

  // Fixed columns keep every item in place when one button is missing.
  return (
    <nav
      aria-label="Phân trang"
      className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-2"
    >
      {page > 1 && (
        <Link
          href={adminListHref(filter, page - 1)}
          className={`${PAGE_LINK} col-start-1`}
        >
          ‹ Trang trước
        </Link>
      )}
      <span className="col-start-2 px-1 text-sm font-semibold whitespace-nowrap text-muted">
        Trang {page}
      </span>
      {hasNext && (
        <Link
          href={adminListHref(filter, page + 1)}
          className={`${PAGE_LINK} col-start-3`}
        >
          Trang sau ›
        </Link>
      )}
    </nav>
  );
}
