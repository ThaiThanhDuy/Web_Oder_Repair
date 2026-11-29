import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CallButton, SampleBadge, ZaloButton } from "@/components/ui";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = {
  title: "Chính sách bảo mật",
  description:
    "Dữ liệu cá nhân được thu thập khi bạn gửi yêu cầu sửa chữa, mục đích sử dụng, thời gian lưu giữ và quyền của bạn.",
  alternates: { canonical: "/chinh-sach-bao-mat" },
};

// SAMPLE policy text: the owner must have it legally reviewed before launch.
function PolicySection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="mt-8">
      <h2>{title}</h2>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

export default function PrivacyPolicyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 md:px-6 md:py-12">
      <div className="rounded-card border border-sample-ink/25 bg-sample-bg p-4 text-sample-ink">
        <SampleBadge />
        <p className="mt-2 font-semibold">
          Bản mẫu — chủ doanh nghiệp cần rà soát theo quy định pháp luật về bảo
          vệ dữ liệu cá nhân.
        </p>
      </div>

      <h1 className="mt-6 text-balance">Chính sách bảo mật</h1>
      <p className="mt-3 text-lg text-muted">
        Chính sách này cho biết {siteConfig.name} xử lý dữ liệu cá nhân của bạn
        như thế nào khi bạn gửi yêu cầu sửa chữa trên trang web.
      </p>

      <PolicySection title="Dữ liệu được thu thập">
        <p>Khi bạn gửi biểu mẫu đặt lịch, chúng tôi thu thập:</p>
        <ul className="list-disc space-y-1 pl-6">
          <li>Họ tên, số điện thoại và địa chỉ cần sửa chữa.</li>
          <li>Loại dịch vụ và mức độ gấp của yêu cầu.</li>
          <li>Thời gian mong muốn và mô tả sự cố (nếu bạn nhập).</li>
          <li>Thời điểm bạn đồng ý để chúng tôi liên hệ.</li>
        </ul>
        <p>
          Để chống gửi tự động (spam), hệ thống có thể dùng số điện thoại và địa
          chỉ IP dưới dạng mã băm, chỉ giữ tạm trong bộ nhớ. Địa chỉ IP không
          được lưu cùng yêu cầu của bạn.
        </p>
      </PolicySection>

      <PolicySection title="Mục đích sử dụng">
        <p>
          Dữ liệu được dùng để liên hệ xác nhận yêu cầu, sắp xếp thợ, thực hiện
          việc sửa chữa và ngăn chặn việc gửi yêu cầu rác.
        </p>
      </PolicySection>

      <PolicySection title="Thời gian lưu giữ">
        <p>
          Thông tin yêu cầu được lưu trong 24 tháng sau khi yêu cầu hoàn tất.
        </p>
      </PolicySection>

      <PolicySection title="Chia sẻ dữ liệu">
        <p>Chúng tôi không bán dữ liệu cá nhân của bạn.</p>
      </PolicySection>

      <PolicySection title="Quyền của bạn">
        <p>
          Bạn có thể yêu cầu xem, chỉnh sửa hoặc xóa dữ liệu cá nhân của mình
          bằng cách gọi hotline {siteConfig.phoneDisplay}.
        </p>
      </PolicySection>

      <PolicySection title="Liên hệ">
        <p>
          Mọi câu hỏi về dữ liệu cá nhân, vui lòng liên hệ {siteConfig.name} (
          {siteConfig.serviceArea}) qua hotline hoặc Zalo.
        </p>
        <div className="flex flex-col gap-3 pt-2 sm:flex-row">
          <CallButton />
          <ZaloButton />
        </div>
      </PolicySection>
    </div>
  );
}
