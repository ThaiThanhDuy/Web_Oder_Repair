import type { Metadata } from "next";
import { connection } from "next/server";
import { BookingForm } from "@/components/booking/booking-form";
import { ClockIcon, PhoneIcon } from "@/components/icons";
import { CallButton, ZaloButton } from "@/components/ui";
import { siteConfig } from "@/config/site";
import { issueFormToken } from "@/server/form-token";
import { submitBooking } from "./actions";

export const metadata: Metadata = {
  title: "Đặt lịch sửa chữa",
  description:
    "Gửi yêu cầu sửa điện, sửa nước tại nhà, chúng tôi sẽ gọi lại để xác nhận. Cần gấp, hãy gọi hotline hoặc nhắn Zalo.",
  alternates: { canonical: "/dat-lich" },
};

const NEXT_STEPS = [
  "Chúng tôi nhận yêu cầu của bạn.",
  "Chúng tôi gọi lại để xác nhận và hẹn thời gian.",
  "Thợ đến kiểm tra, báo giá trước khi làm.",
];

// First on the page: calling is the fastest way. overflow-clip contains the
// pulse ring.
function UrgentBox() {
  return (
    <section
      aria-labelledby="urgent-title"
      className="mt-5 overflow-clip rounded-card border-2 border-call/40 bg-emerald-50 p-4 lg:flex lg:items-center lg:justify-between lg:gap-6 lg:p-5"
    >
      <h2
        id="urgent-title"
        className="flex items-start gap-2.5 text-lg md:text-xl"
      >
        <PhoneIcon className="mt-0.5 size-5 shrink-0 text-call" />
        <span className="text-balance">Cần gấp? Gọi ngay sẽ nhanh hơn</span>
      </h2>
      <div className="mt-3 flex flex-col gap-3 sm:flex-row lg:mt-0">
        <CallButton size="lg" pulse />
        <ZaloButton size="lg" />
      </div>
    </section>
  );
}

function BookingAside() {
  return (
    <aside aria-label="Hỗ trợ đặt lịch" className="mt-6 space-y-6 md:mt-0">
      <div className="rounded-card border border-line bg-white p-5 shadow-sm">
        <h2 className="text-lg md:text-xl">Sau khi bạn gửi</h2>
        <ol className="mt-4 space-y-4">
          {NEXT_STEPS.map((step, index) => (
            <li key={step} className="flex gap-3">
              {/* The <ol> already conveys the order. */}
              <span
                aria-hidden="true"
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sky-100 font-extrabold text-brand-dark"
              >
                {index + 1}
              </span>
              <span className="pt-0.5">{step}</span>
            </li>
          ))}
        </ol>
      </div>

      <div className="on-dark overflow-clip rounded-card bg-brand-deep p-5 text-white shadow-sm">
        <h2 className="flex items-center gap-2 text-lg md:text-xl">
          <ClockIcon className="size-5 shrink-0 text-elec" />
          Hotline {siteConfig.hours}
        </h2>
        <p className="mt-3 text-2xl font-extrabold tabular-nums">
          {siteConfig.phoneDisplay}
        </p>
        <p className="mt-1 text-sky-100">{siteConfig.serviceArea}</p>
        <div className="mt-4 flex flex-col gap-3">
          <CallButton label="Gọi ngay" className="ring-1 ring-white/25" />
          <ZaloButton />
        </div>
      </div>
    </aside>
  );
}

// No .reveal and no element animation here: visitors came to call or to book.
export default async function BookingPage() {
  // Renders per request: every visitor gets a freshly dated form token.
  await connection();
  const formToken = issueFormToken();

  return (
    <div className="border-b border-line bg-linear-to-b from-sky-100 via-surface to-surface">
      <div className="mx-auto max-w-6xl px-4 py-6 md:px-6 md:py-12">
        <h1 className="text-balance">Đặt lịch sửa chữa</h1>
        <p className="mt-2 text-lg text-muted">
          Điền thông tin bên dưới, chúng tôi sẽ gọi lại để xác nhận.
        </p>
        <UrgentBox />

        <div className="mt-6 md:grid md:grid-cols-3 md:items-start md:gap-6">
          <div className="rounded-card border border-line bg-white p-4 shadow-sm sm:p-6 md:col-span-2">
            <h2 id="booking-form-title" className="mb-5 text-xl md:text-2xl">
              Thông tin yêu cầu
            </h2>
            <BookingForm action={submitBooking} initialToken={formToken} />
          </div>
          <BookingAside />
        </div>
      </div>
    </div>
  );
}
