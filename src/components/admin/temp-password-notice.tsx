"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

/**
 * Shows a generated temporary password once. It lives only in the action
 * state of this page view: it is not written to the URL, storage or a log.
 */
export function TempPasswordNotice({
  title,
  password,
  showAddLink = true,
}: {
  title: string;
  password: string;
  showAddLink?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.focus();
  }, []);

  const link =
    "inline-flex min-h-11 items-center font-bold text-brand underline underline-offset-4";
  return (
    <div
      ref={ref}
      role="status"
      tabIndex={-1}
      className="mt-4 space-y-3 rounded-card border-2 border-call bg-emerald-50 p-4"
    >
      <p className="font-bold text-ink">{title}</p>
      <p>Mật khẩu tạm thời (chỉ hiện một lần):</p>
      <p
        translate="no"
        className="rounded-xl bg-white p-3 text-center font-mono text-2xl tracking-wider break-all text-ink select-all"
      >
        {password}
      </p>
      <p>
        Hãy đưa mật khẩu này trực tiếp hoặc qua điện thoại cho đúng người dùng.
        Khi đăng nhập lần đầu, họ phải đặt mật khẩu mới.
      </p>
      <div className="flex flex-col gap-1 sm:flex-row sm:gap-6">
        <Link href="/admin/tai-khoan" className={link}>
          Về danh sách tài khoản
        </Link>
        {showAddLink && (
          // A plain link: a client-side visit to the same page would keep
          // this state, and with it the password, on screen.
          // eslint-disable-next-line @next/next/no-html-link-for-pages
          <a href="/admin/tai-khoan/moi" className={link}>
            Thêm tài khoản khác
          </a>
        )}
      </div>
    </div>
  );
}
