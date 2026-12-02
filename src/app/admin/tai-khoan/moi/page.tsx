import type { Metadata } from "next";
import Link from "next/link";
import { AdminHeader } from "@/components/admin/admin-header";
import { CreateAccountForm } from "@/components/admin/create-account-form";
import { requirePermission } from "@/server/admin/auth";
import { createAccountAction } from "../actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Thêm tài khoản" };

export default async function NewAccountPage() {
  const session = await requirePermission("accounts:manage");

  return (
    <>
      <AdminHeader user={session} />
      <main className="mx-auto max-w-3xl px-4 pt-2 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        <Link
          href="/admin/tai-khoan"
          className="inline-flex min-h-11 items-center pr-4 font-bold text-brand"
        >
          ‹ Tài khoản
        </Link>
        <div className="mt-1 rounded-card border border-line bg-white p-4 shadow-sm">
          <h1 className="text-2xl">Thêm tài khoản</h1>
          <CreateAccountForm action={createAccountAction} />
        </div>
      </main>
    </>
  );
}
