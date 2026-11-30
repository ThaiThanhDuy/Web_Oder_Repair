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
import { getRepairRequest } from "@/server/admin/requests-repo";
import { isRequestId } from "@/server/admin/requests-schema";
import { updateRequestAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function AdminRequestPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();
  const { id } = await params;
  // Before any query: Postgres would log an invalid uuid literal.
  if (!isRequestId(id)) notFound();
  const request = await getRepairRequest(id);
  if (!request) notFound();

  return (
    <>
      <AdminHeader />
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
          <StatusHistory events={request.events} />
        </div>

        <p className="mt-4 text-center text-sm text-muted">
          Cập nhật lần cuối: {formatDateTimeVn(request.updatedAt)}
        </p>
      </main>
    </>
  );
}
