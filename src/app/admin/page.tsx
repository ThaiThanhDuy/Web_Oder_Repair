import { AdminHeader } from "@/components/admin/admin-header";
import { requireAdmin } from "@/server/admin/auth";

export const dynamic = "force-dynamic";

// Placeholder until the request list ships (T8).
export default async function AdminPage() {
  await requireAdmin();

  return (
    <>
      <AdminHeader />
      <main className="mx-auto max-w-3xl px-4 pt-4 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        <p className="text-muted">Đang xây dựng</p>
      </main>
    </>
  );
}
