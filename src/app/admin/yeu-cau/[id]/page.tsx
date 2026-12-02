import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminHeader } from "@/components/admin/admin-header";
import {
  DETAIL_CARD,
  DETAIL_HEADING,
  RequestInfo,
  RequestSummary,
} from "@/components/admin/request-details";
import { StatusHistory } from "@/components/admin/status-history";
import { UpdateForm } from "@/components/admin/update-form";
import { formatDateTimeVn } from "@/lib/format";
import { requireAdmin } from "@/server/admin/auth";
import { requestScope } from "@/server/admin/permissions";
import {
  getRepairRequest,
  type TimelineEvent,
} from "@/server/admin/requests-repo";
import { isRequestId } from "@/server/admin/requests-schema";
import { updateRequestAction } from "./actions";

export const dynamic = "force-dynamic";

// Interim: status events only, until the full timeline is rendered.
function statusEvents(timeline: TimelineEvent[]) {
  return timeline.flatMap((event) =>
    event.kind === "status"
      ? [
          {
            fromStatus: event.fromStatus,
            toStatus: event.toStatus,
            changedAt: event.at,
          },
        ]
      : [],
  );
}

export default async function AdminRequestPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireAdmin();
  const { id } = await params;
  // Before any query: Postgres would log an invalid uuid literal.
  if (!isRequestId(id)) notFound();
  const request = await getRepairRequest(id, requestScope(session));
  if (!request) notFound();

  return (
    <>
      <AdminHeader user={session} />
      <main className="mx-auto max-w-3xl px-4 pt-2 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        <Link
          href="/admin"
          className="inline-flex min-h-11 items-center pr-4 font-bold text-brand"
        >
          ‹ Danh sách
        </Link>

        <div className="mt-1 space-y-3">
          <RequestSummary request={request} />
          <RequestInfo request={request} />
          <section aria-labelledby="update-heading" className={DETAIL_CARD}>
            <h2 id="update-heading" className={DETAIL_HEADING}>
              Cập nhật
            </h2>
            <UpdateForm
              action={updateRequestAction}
              id={request.id}
              version={request.version}
              status={request.status}
              adminNote={request.adminNote}
            />
          </section>
          <StatusHistory events={statusEvents(request.timeline)} />
        </div>

        <p className="mt-4 text-center text-sm text-muted">
          Cập nhật lần cuối: {formatDateTimeVn(request.updatedAt)}
        </p>
      </main>
    </>
  );
}
