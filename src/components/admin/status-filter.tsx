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
  "inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-semibold whitespace-nowrap transition duration-150 active:scale-[.98]";
// Sticky: after a full page load the row starts at the left, so a selected chip
// further right is pinned to the screen edge instead of being off screen (no
// client JS). The ring separates it from the chips it covers. The row has no
// scroll snapping: that can park a chip right under the pinned one.
const CHIP_ACTIVE =
  "sticky inset-x-4 z-10 border-brand bg-brand text-white ring-4 ring-surface";
// A focused chip is raised so the pinned one cannot hide it.
const CHIP_IDLE =
  "relative border-line bg-white text-ink hover:border-brand focus-visible:z-20";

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
  filters = ADMIN_STATUS_FILTERS,
}: {
  active: AdminStatusFilter;
  counts: Record<RequestStatus, number>;
  filters?: readonly AdminStatusFilter[];
}) {
  return (
    // Bleeds into the page's px-4 so chips scroll to the screen edge. The top
    // padding keeps the focus outline from being clipped by the scroll box.
    <nav
      aria-label="Lọc theo trạng thái"
      className="-mx-4 scroll-px-4 overflow-x-auto pt-1.5 pb-2"
    >
      {/* As wide as all chips: a sticky chip cannot leave its parent's box. */}
      <div className="flex w-max gap-2 px-4">
        {filters.map((filter) => (
          <Link
            key={filter}
            href={adminListHref(filter)}
            aria-current={filter === active ? "page" : undefined}
            className={`${CHIP_BASE} ${filter === active ? CHIP_ACTIVE : CHIP_IDLE}`}
          >
            {`${FILTER_LABELS[filter]} · ${countFor(filter, counts)}`}
          </Link>
        ))}
      </div>
    </nav>
  );
}
