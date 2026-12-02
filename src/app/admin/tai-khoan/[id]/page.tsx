import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccountEditForm } from "@/components/admin/account-edit-form";
import {
  DisableAccountForm,
  ResetPasswordForm,
} from "@/components/admin/account-danger-forms";
import { RolePill } from "@/components/admin/account-card";
import { AdminHeader } from "@/components/admin/admin-header";
import {
  DETAIL_CARD,
  DETAIL_HEADING,
} from "@/components/admin/request-details";
import { formatDateTimeVn } from "@/lib/format";
import { getStaffAccount } from "@/server/admin/accounts-repo";
import { isAccountId } from "@/server/admin/accounts-schema";
import { requirePermission } from "@/server/admin/auth";
import {
  resetPasswordAction,
  setDisabledAction,
  updateAccountAction,
} from "../actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Tài khoản nhân viên" };

const PILL = "rounded-full px-2.5 py-0.5 text-sm font-semibold";

export default async function AccountDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePermission("accounts:manage");
  const { id } = await params;
  // Before any query: Postgres would log an invalid uuid literal.
  if (!isAccountId(id)) notFound();
  const account = await getStaffAccount(id);
  if (!account) notFound();
  const isSelf = account.id === session.accountId;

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

        <div className="mt-1 space-y-3">
          <div className={`${DETAIL_CARD} break-words`}>
            <h1 className="text-2xl">{account.displayName}</h1>
            <p className="mt-0.5 text-muted">@{account.username}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <RolePill role={account.role} />
              {account.disabled ? (
                <span className={`${PILL} bg-slate-200 text-slate-700`}>
                  Đã khóa
                </span>
              ) : (
                <span className={`${PILL} bg-emerald-100 text-emerald-900`}>
                  Đang hoạt động
                </span>
              )}
              {isSelf && (
                <span className={`${PILL} bg-slate-100 text-ink`}>Bạn</span>
              )}
            </div>
            <p className="mt-2 text-sm text-muted">
              Tạo lúc {formatDateTimeVn(account.createdAt)}
            </p>
            {account.mustChangePassword && (
              <p className="mt-1 text-sm text-amber-800">Chưa đổi mật khẩu</p>
            )}
          </div>

          <section aria-labelledby="info-heading" className={DETAIL_CARD}>
            <h2 id="info-heading" className={DETAIL_HEADING}>
              Thông tin
            </h2>
            <AccountEditForm
              action={updateAccountAction}
              id={account.id}
              displayName={account.displayName}
              role={account.role}
              isSelf={isSelf}
            />
          </section>

          {isSelf ? (
            <section className={DETAIL_CARD}>
              <p className="text-muted">Đây là tài khoản của bạn.</p>
              <Link
                href="/admin/doi-mat-khau"
                className="mt-1 inline-flex min-h-11 items-center font-bold text-brand underline underline-offset-4"
              >
                Đổi mật khẩu
              </Link>
            </section>
          ) : (
            <>
              <section aria-labelledby="reset-heading" className={DETAIL_CARD}>
                <h2 id="reset-heading" className={DETAIL_HEADING}>
                  Mật khẩu
                </h2>
                <ResetPasswordForm
                  action={resetPasswordAction}
                  id={account.id}
                  username={account.username}
                />
              </section>
              <section aria-labelledby="lock-heading" className={DETAIL_CARD}>
                <h2 id="lock-heading" className={DETAIL_HEADING}>
                  Khóa tài khoản
                </h2>
                <DisableAccountForm
                  action={setDisabledAction}
                  id={account.id}
                  disabled={account.disabled}
                />
              </section>
            </>
          )}
        </div>
      </main>
    </>
  );
}
