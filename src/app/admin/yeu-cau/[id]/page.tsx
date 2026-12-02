import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminHeader } from "@/components/admin/admin-header";
import { AssignForm } from "@/components/admin/assign-form";
import {
  DETAIL_CARD,
  DETAIL_HEADING,
  RequestInfo,
  RequestSummary,
} from "@/components/admin/request-details";
import { JobView } from "@/components/admin/job-view";
import { Timeline } from "@/components/admin/timeline";
import { UpdateForm } from "@/components/admin/update-form";
import { formatDateTimeVn } from "@/lib/format";
import { requireAdmin } from "@/server/admin/auth";
import { listActiveTechnicians } from "@/server/admin/accounts-repo";
import { can, requestScope } from "@/server/admin/permissions";
import { getJob, getRepairRequest } from "@/server/admin/requests-repo";
import { isRequestId } from "@/server/admin/requests-schema";
import {
  assignRequestAction,
  progressAction,
  updateRequestAction,
} from "./actions";

export const dynamic = "force-dynamic";

export default async function AdminRequestPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireAdmin();
  const { id } = await params;
  // Before any query: Postgres would log an invalid uuid literal.
  if (!isRequestId(id)) notFound();
  // A technician gets the job view (assigned jobs only); everyone else without
  // read_all gets the same 404 as an unknown id.
  if (!can(session.role, "requests:read_all")) {
    if (!can(session.role, "jobs:progress")) notFound();
    const job = await getJob(id, requestScope(session));
    if (!job) notFound();
    return (
      <>
        <AdminHeader user={session} />
        <JobView job={job} action={progressAction} />
      </>
    );
  }
  const request = await getRepairRequest(id, requestScope(session));
  if (!request) notFound();
  const technicians = await listActiveTechnicians();
  const { assignee } = request;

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
          <section aria-labelledby="assign-heading" className={DETAIL_CARD}>
            <h2 id="assign-heading" className={DETAIL_HEADING}>
              Giao việc
            </h2>
            <p className="mt-2">
              {assignee ? (
                <>
                  Đang giao: <strong>{assignee.displayName}</strong>
                  {assignee.disabled && " (đã khóa)"}
                </>
              ) : (
                "Chưa giao"
              )}
            </p>
            {technicians.length === 0 && (
              <p className="mt-2 text-muted">
                Chưa có tài khoản thợ nào.
                {can(session.role, "accounts:manage") && (
                  <>
                    {" "}
                    <Link
                      href="/admin/tai-khoan/moi"
                      className="font-bold text-brand underline underline-offset-4"
                    >
                      Thêm tài khoản
                    </Link>
                  </>
                )}
              </p>
            )}
            {(technicians.length > 0 || assignee) && (
              <AssignForm
                action={assignRequestAction}
                id={request.id}
                version={request.version}
                current={assignee}
                technicians={technicians}
              />
            )}
          </section>
          <Timeline events={request.timeline} />
        </div>

        <p className="mt-4 text-center text-sm text-muted">
          Cập nhật lần cuối: {formatDateTimeVn(request.updatedAt)}
        </p>
      </main>
    </>
  );
}
