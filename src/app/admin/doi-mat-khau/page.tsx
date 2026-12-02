import type { Metadata } from "next";
import Link from "next/link";
import { AdminHeader } from "@/components/admin/admin-header";
import { ChangePasswordForm } from "@/components/admin/change-password-form";
import { requireAdmin } from "@/server/admin/auth";
import { changePasswordAction } from "./actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Đổi mật khẩu" };

export default async function ChangePasswordPage() {
  // Passes while the password must be changed: this is the one page for that.
  const session = await requireAdmin({ allowPasswordChange: true });
  const mustChange = session.mustChangePassword;

  return (
    <>
      <AdminHeader user={session} />
      <main className="mx-auto max-w-3xl px-4 pt-2 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        {!mustChange && (
          <Link
            href="/admin"
            className="inline-flex min-h-11 items-center pr-4 font-bold text-brand"
          >
            ‹ Danh sách yêu cầu
          </Link>
        )}
        <div className="mt-1 rounded-card border border-line bg-white p-4 shadow-sm">
          <h1 className="text-2xl">
            {mustChange ? "Đặt mật khẩu mới" : "Đổi mật khẩu"}
          </h1>
          {mustChange && (
            <p className="mt-3 rounded-xl border-2 border-amber-500 bg-amber-50 p-3 font-semibold text-amber-900">
              Bạn đang dùng mật khẩu tạm thời. Hãy đặt mật khẩu mới để tiếp tục.
            </p>
          )}
          <ChangePasswordForm
            action={changePasswordAction}
            username={session.username}
          />
        </div>
      </main>
    </>
  );
}
