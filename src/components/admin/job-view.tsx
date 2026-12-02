import Link from "next/link";
import type { progressAction } from "@/app/admin/yeu-cau/[id]/actions";
import { TECH_TRANSITIONS } from "@/lib/staff";
import type { JobDetail } from "@/server/admin/requests-repo";
import { JobProgressForm } from "./job-progress-form";
import {
  DETAIL_CARD,
  DETAIL_HEADING,
  RequestInfo,
  RequestSummary,
} from "./request-details";
import { StatusBadge } from "./status-badge";

/**
 * What a technician sees of a job assigned to them. No internal note, history,
 * assigner or consent time: `JobDetail` does not even carry them.
 */
export function JobView({
  job,
  action,
}: {
  job: JobDetail;
  action: typeof progressAction;
}) {
  const targets = TECH_TRANSITIONS[job.status];

  return (
    <main className="mx-auto max-w-3xl px-4 pt-2 pb-[calc(2rem+env(safe-area-inset-bottom))]">
      <Link
        href="/admin"
        className="inline-flex min-h-11 items-center pr-4 font-bold text-brand"
      >
        ‹ Việc được giao
      </Link>

      <div className="mt-1 space-y-3">
        <RequestSummary request={job} />
        <RequestInfo request={job} />
        <section aria-labelledby="progress-heading" className={DETAIL_CARD}>
          <h2 id="progress-heading" className={DETAIL_HEADING}>
            Tiến độ
          </h2>
          <p className="mt-3 flex items-center gap-2">
            Hiện tại: <StatusBadge status={job.status} />
          </p>
          <div className="mt-3 space-y-3">
            {targets.length === 0 ? (
              <p className="text-muted">Yêu cầu đã hủy, không cần cập nhật.</p>
            ) : (
              // Keyed by position: after a move the form stays mounted, so its
              // "saved" alert survives while the button changes to the next step.
              targets.map((to, index) => (
                <JobProgressForm
                  key={index}
                  action={action}
                  id={job.id}
                  version={job.version}
                  status={job.status}
                  to={to}
                />
              ))
            )}
          </div>
        </section>
      </div>

      <p className="mt-4 text-center text-sm text-muted">
        Gọi khách trước khi đến. Liên hệ người giao việc nếu cần đổi lịch hoặc
        hủy.
      </p>
    </main>
  );
}
