import type { Metadata } from "next";
import { ButtonLink, CallButton, ZaloButton } from "@/components/ui";

export const metadata: Metadata = {
  title: "Đã nhận yêu cầu",
  description: "Yêu cầu sửa chữa của bạn đã được gửi.",
  alternates: { canonical: "/dat-lich/thanh-cong" },
  robots: { index: false },
};

// Static and free of personal data: nothing about the request reaches this page.
export default function BookingSuccessPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 text-center md:px-6 md:py-20">
      <span className="mx-auto flex size-24 items-center justify-center rounded-full bg-emerald-50 ring-8 ring-emerald-50/60">
        <svg
          width={64}
          height={64}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
          className="text-call"
        >
          <circle cx="12" cy="12" r="10" className="opacity-25" />
          {/* pathLength={1} is what .anim-draw's dash pattern expects. */}
          <path d="m7.5 12.5 3 3 6-6.5" pathLength={1} className="anim-draw" />
        </svg>
      </span>
      <h1 className="mt-6 text-balance">
        {/* "yêu cầu" is one word: keep it on one line. */}
        Đã nhận <span className="whitespace-nowrap">yêu cầu</span> của bạn
      </h1>
      <p className="mt-3 text-lg text-muted">
        Chúng tôi sẽ gọi lại để xác nhận.
      </p>
      <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
        <CallButton size="lg" />
        <ZaloButton size="lg" />
        <ButtonLink href="/" variant="outline" size="lg">
          Về trang chủ
        </ButtonLink>
      </div>
    </div>
  );
}
