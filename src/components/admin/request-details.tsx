import type { ReactNode } from "react";
import { PhoneIcon } from "@/components/icons";
import { ButtonLink } from "@/components/ui";
import {
  CATEGORY_LABELS,
  URGENCY_LABELS,
  type RequestStatus,
  type ServiceCategory,
  type Urgency,
} from "@/lib/booking";
import { telHref } from "@/lib/contact";
import { formatDateTimeVn } from "@/lib/format";
import { formatVnPhoneDisplay } from "@/lib/phone";
import { StatusBadge, UrgentBadge } from "./status-badge";

export const DETAIL_CARD =
  "rounded-card border border-line bg-white p-4 shadow-sm";
export const DETAIL_HEADING = "text-lg tracking-normal";

export interface RequestDetailsData {
  createdAt: Date;
  customerName: string;
  phone: string;
  address: string;
  serviceCategory: ServiceCategory;
  urgency: Urgency;
  preferredTime: string | null;
  status: RequestStatus;
  description: string | null;
  /** Left out for the technician's job view: consent time is not theirs to see. */
  consentAt?: Date;
}

/** Who it is, how it stands, and the one-tap call. */
export function RequestSummary({ request }: { request: RequestDetailsData }) {
  return (
    <div className={`${DETAIL_CARD} break-words`}>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={request.status} />
        <UrgentBadge urgency={request.urgency} />
      </div>
      <h1 className="mt-2 text-2xl">{request.customerName}</h1>
      <p className="mt-1 text-sm text-muted">
        Gửi lúc{" "}
        <time dateTime={request.createdAt.toISOString()}>
          {formatDateTimeVn(request.createdAt)}
        </time>
      </p>
      <ButtonLink
        href={telHref(request.phone)}
        variant="call"
        size="lg"
        className="mt-3 w-full"
      >
        <PhoneIcon className="size-5 shrink-0" />
        {`Gọi ${formatVnPhoneDisplay(request.phone)}`}
      </ButtonLink>
    </div>
  );
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="py-2.5 first:pt-0 last:pb-0">
      <dt className="text-sm text-muted">{term}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  );
}

/** What the customer sent. All of it is rendered as text, never as HTML. */
export function RequestInfo({ request }: { request: RequestDetailsData }) {
  return (
    <section aria-labelledby="info-heading" className={DETAIL_CARD}>
      <h2 id="info-heading" className={DETAIL_HEADING}>
        Thông tin yêu cầu
      </h2>
      <dl className="mt-3 divide-y divide-line">
        <Row term="Dịch vụ">{CATEGORY_LABELS[request.serviceCategory]}</Row>
        <Row term="Mức độ">{URGENCY_LABELS[request.urgency]}</Row>
        <Row term="Thời gian mong muốn">{request.preferredTime ?? "—"}</Row>
        <Row term="Địa chỉ">{request.address}</Row>
        <Row term="Mô tả">
          <span className="whitespace-pre-wrap">
            {request.description ?? "—"}
          </span>
        </Row>
        {request.consentAt && (
          <Row term="Đồng ý liên hệ lúc">
            <time dateTime={request.consentAt.toISOString()}>
              {formatDateTimeVn(request.consentAt)}
            </time>
          </Row>
        )}
      </dl>
    </section>
  );
}
