import Link from "next/link";
import {
  ADMIN_STATUS_FILTERS,
  FILTER_LABELS,
  OPEN_STATUSES,
  type AdminStatusFilter,
} from "@/lib/admin";
import { REQUEST_STATUSES, type RequestStatus } from "@/lib/booking";
import { adminListHref } from "./pagination";

const CHIP_BASE =
  "inline-flex min-h-11 shrink-0 snap-start items-center rounded-full border px-4 text-sm font-semibold whitespace-nowrap transition duration-150 active:scale-[.98]";
const CHIP_ACTIVE = "border-brand bg-brand text-white";
const CHIP_IDLE = "border-line bg-white text-ink hover:border-brand";

function countFor(
  filter: AdminStatusFilter,
  counts: Record<RequestStatus, number>,
): number {
  if (filter !== "open" && filter !== "all") return counts[filter];
  const statuses = filter === "open" ? OPEN_STATUSES : REQUEST_STATUSES;
  return statuses.reduce((sum, status) => sum + counts[status], 0);
}

export function StatusFilter({
  active,
  counts,
}: {
  active: AdminStatusFilter;
  counts: Record<RequestStatus, number>;
}) {
  return (
    // Bleeds into the page's px-4 so chips scroll to the screen edge. The top
    // padding keeps the focus outline from being clipped by the scroll box.
    <nav
      aria-label="Lọc theo trạng thái"
      className="-mx-4 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 pt-1.5 pb-2"
    >
      {ADMIN_STATUS_FILTERS.map((filter) => (
        <Link
          key={filter}
          href={adminListHref(filter)}
          aria-current={filter === active ? "page" : undefined}
          className={`${CHIP_BASE} ${filter === active ? CHIP_ACTIVE : CHIP_IDLE}`}
        >
          {`${FILTER_LABELS[filter]} · ${countFor(filter, counts)}`}
        </Link>
      ))}
    </nav>
  );
}
