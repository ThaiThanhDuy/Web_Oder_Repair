import { STATUS_LABELS } from "@/lib/admin";
import { formatDateTimeVn } from "@/lib/format";
import type { TimelineEvent } from "@/server/admin/requests-repo";
import { DETAIL_CARD, DETAIL_HEADING } from "./request-details";

function describeEvent(event: TimelineEvent): string {
  if (event.kind === "status") {
    const to = STATUS_LABELS[event.toStatus];
    return event.fromStatus === null
      ? `Tạo yêu cầu · ${to}`
      : `${STATUS_LABELS[event.fromStatus]} → ${to}`;
  }
  const { fromName, toName } = event;
  if (fromName !== null && toName !== null) {
    return `Giao lại: ${fromName} → ${toName}`;
  }
  if (toName !== null) return `Giao cho ${toName}`;
  if (fromName !== null) return `Bỏ giao ${fromName}`;
  return "Thay đổi giao việc";
}

/** " · name"; the system acts on an assignment when an account is disabled. */
function actorSuffix(event: TimelineEvent): string {
  if (event.actorName !== null) return ` · ${event.actorName}`;
  return event.kind === "assignment" ? " · Hệ thống" : "";
}

/** Status and assignment events in the order given (newest first). */
export function Timeline({ events }: { events: TimelineEvent[] }) {
  return (
    <section aria-labelledby="history-heading" className={DETAIL_CARD}>
      <h2 id="history-heading" className={DETAIL_HEADING}>
        Lịch sử
      </h2>
      <ol className="mt-3 ml-1.5 border-l-2 border-line">
        {events.map((event, index) => (
          // The list is never reordered on the client.
          <li key={index} className="relative pb-4 pl-4 last:pb-0">
            <span
              aria-hidden="true"
              className={`absolute top-1.5 -left-[7px] size-3 rounded-full ring-2 ring-white ${index === 0 ? "bg-brand" : "bg-slate-400"}`}
            />
            <p className="font-semibold">{describeEvent(event)}</p>
            <p className="text-sm text-muted">
              <time dateTime={event.at.toISOString()}>
                {formatDateTimeVn(event.at)}
              </time>
              {actorSuffix(event)}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
