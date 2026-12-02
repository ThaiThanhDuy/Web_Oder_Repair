import type { Metadata } from "next";
import Link from "next/link";
import { AccountCard } from "@/components/admin/account-card";
import { AdminHeader } from "@/components/admin/admin-header";
import { listStaffAccounts } from "@/server/admin/accounts-repo";
import { requirePermission } from "@/server/admin/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Tài khoản nhân viên" };

export default async function AccountsPage() {
  const session = await requirePermission("accounts:manage");
  const accounts = await listStaffAccounts();

  return (
    <>
      <AdminHeader user={session} />
      <main className="mx-auto max-w-3xl px-4 pt-2 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        <Link
          href="/admin"
          className="inline-flex min-h-11 items-center pr-4 font-bold text-brand"
        >
          ‹ Danh sách yêu cầu
        </Link>
        <h1 className="mt-1 text-2xl">Tài khoản nhân viên</h1>
        <Link
          href="/admin/tai-khoan/moi"
          className="mt-3 flex min-h-12 w-full items-center justify-center rounded-full bg-brand px-6 font-bold text-white transition duration-150 hover:bg-brand-dark active:scale-[.98] sm:inline-flex sm:w-auto"
        >
          Thêm tài khoản
        </Link>
        <ul className="mt-4 space-y-3">
          {accounts.map((account) => (
            <AccountCard
              key={account.id}
              account={account}
              isSelf={account.id === session.accountId}
            />
          ))}
        </ul>
      </main>
    </>
  );
}
