import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/admin/login-form";
import { siteConfig } from "@/config/site";
import { getAdminSession } from "@/server/admin/auth";
import { loginAction } from "./actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Đăng nhập" };

export default async function LoginPage() {
  if (await getAdminSession()) redirect("/admin");

  return (
    <main className="grid min-h-dvh grid-cols-1 place-items-center px-4 pt-[calc(2rem+env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))]">
      <div className="w-full max-w-sm">
        <div className="rounded-card border border-line bg-white p-4 shadow-sm">
          <p className="text-sm font-bold text-brand">{siteConfig.name}</p>
          <h1 className="mt-1 text-2xl">Đăng nhập</h1>
          <LoginForm action={loginAction} />
        </div>
        <p className="mt-4 text-center text-sm text-muted">
          Trang dành riêng cho nhân viên của cửa hàng.
        </p>
      </div>
    </main>
  );
}
