import Link from "next/link";
import { PhoneIcon } from "@/components/icons";
import {
  CATEGORY_LABELS,
  type RequestStatus,
  type ServiceCategory,
  type Urgency,
} from "@/lib/booking";
import { telHref } from "@/lib/contact";
import { formatDateTimeVn } from "@/lib/format";
import { formatVnPhoneDisplay } from "@/lib/phone";
import { StatusBadge, UrgentBadge } from "./status-badge";

export interface RequestCardData {
  id: string;
  createdAt: Date;
  customerName: string;
  phone: string;
  address: string;
  serviceCategory: ServiceCategory;
  urgency: Urgency;
  preferredTime: string | null;
  status: RequestStatus;
  /** Only read when `showAssignee` is set. */
  assigneeName?: string | null;
}

const CATEGORY_COLORS: Record<ServiceCategory, string> = {
  electrical: "text-elec-ink",
  plumbing: "text-water-ink",
  other: "text-ink",
};

/**
 * The name link is stretched over the whole card (::after), so the card is one
 * tap target without nesting links. The call link sits above it (z-10).
 */
export function RequestCard({
  request,
  showAssignee = false,
}: {
  request: RequestCardData;
  showAssignee?: boolean;
}) {
  return (
    <li className="relative rounded-card border border-line bg-white p-4 break-words shadow-sm transition-colors has-[h2_a:active]:bg-surface has-[h2_a:hover]:border-brand">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={request.status} />
        <UrgentBadge urgency={request.urgency} />
        <time
          dateTime={request.createdAt.toISOString()}
          className="ml-auto text-right text-sm whitespace-nowrap text-muted"
        >
          {formatDateTimeVn(request.createdAt)}
        </time>
      </div>

      <h2 className="mt-2 text-lg leading-snug tracking-normal">
        <Link
          href={`/admin/yeu-cau/${request.id}`}
          className="text-lg font-bold text-ink after:absolute after:inset-0 after:rounded-card"
        >
          {request.customerName}
        </Link>
      </h2>

      <p className="mt-1 text-sm">
        <span
          className={`font-semibold ${CATEGORY_COLORS[request.serviceCategory]}`}
        >
          {CATEGORY_LABELS[request.serviceCategory]}
        </span>
        {request.preferredTime && (
          <span className="text-muted"> · {request.preferredTime}</span>
        )}
        {showAssignee &&
          (request.assigneeName ? (
            <span className="text-muted"> · Thợ: {request.assigneeName}</span>
          ) : (
            <span className="text-muted"> · Chưa giao</span>
          ))}
      </p>

      <p className="mt-1 line-clamp-2 text-muted">{request.address}</p>

      <a
        href={telHref(request.phone)}
        className="relative z-10 mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-call px-4 text-center font-bold text-white transition duration-150 hover:bg-call-hover active:scale-[.98]"
      >
        <PhoneIcon className="size-5 shrink-0" />
        {`Gọi ${formatVnPhoneDisplay(request.phone)}`}
      </a>
    </li>
  );
}
