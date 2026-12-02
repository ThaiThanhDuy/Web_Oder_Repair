import { STATUS_LABELS } from "@/lib/admin";
import type { RequestStatus } from "@/lib/booking";
import { formatDateTimeVn } from "@/lib/format";
import { DETAIL_CARD, DETAIL_HEADING } from "./request-details";

export interface StatusHistoryEvent {
  fromStatus: RequestStatus | null;
  toStatus: RequestStatus;
  changedAt: Date;
}

function describeEvent({ fromStatus, toStatus }: StatusHistoryEvent): string {
  const to = STATUS_LABELS[toStatus];
  return fromStatus === null
    ? `Tạo yêu cầu · ${to}`
    : `${STATUS_LABELS[fromStatus]} → ${to}`;
}

/** Timeline in the order given (newest first). */
export function StatusHistory({ events }: { events: StatusHistoryEvent[] }) {
  return (
    <section aria-labelledby="history-heading" className={DETAIL_CARD}>
      <h2 id="history-heading" className={DETAIL_HEADING}>
        Lịch sử trạng thái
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
            <time
              dateTime={event.changedAt.toISOString()}
              className="block text-sm text-muted"
            >
              {formatDateTimeVn(event.changedAt)}
            </time>
          </li>
        ))}
      </ol>
    </section>
  );
}
