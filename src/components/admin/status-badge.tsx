import { STATUS_LABELS } from "@/lib/admin";
import type { RequestStatus, Urgency } from "@/lib/booking";

const BADGE_BASE =
  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap";

// Full class names so Tailwind can find them.
const STATUS_COLORS: Record<RequestStatus, string> = {
  new: "bg-sky-100 text-sky-900",
  contacted: "bg-indigo-100 text-indigo-900",
  scheduled: "bg-amber-100 text-amber-900",
  in_progress: "bg-violet-100 text-violet-900",
  done: "bg-emerald-100 text-emerald-900",
  cancelled: "bg-slate-200 text-slate-700",
};

export function StatusBadge({ status }: { status: RequestStatus }) {
  return (
    <span className={`${BADGE_BASE} ${STATUS_COLORS[status]}`}>
      <span aria-hidden="true" className="size-2 rounded-full bg-current" />
      {STATUS_LABELS[status]}
    </span>
  );
}

/** Renders nothing for a request that is not urgent. */
export function UrgentBadge({ urgency }: { urgency: Urgency }) {
  if (urgency !== "urgent") return null;
  return (
    <span className={`${BADGE_BASE} bg-red-50 text-danger ring-1 ring-red-200`}>
      Gấp
    </span>
  );
}
