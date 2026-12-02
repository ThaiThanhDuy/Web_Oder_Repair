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
        <p>
          Máy chủ web không ghi nhật ký truy cập và được cấu hình để bỏ địa chỉ
          IP khỏi nhật ký lỗi kỹ thuật. Nhật ký của ứng dụng không ghi họ tên,
          số điện thoại hay địa chỉ.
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
          Mỗi yêu cầu được lưu tối đa 24 tháng kể từ lần cập nhật gần nhất (ví
          dụ: khi đổi trạng thái, giao việc cho thợ hoặc sửa thông tin theo đề
          nghị của bạn), dù yêu cầu đã hoàn tất hay chưa. Sau thời hạn này, hệ
          thống tự động xóa hẳn yêu cầu cùng lịch sử trạng thái của nó. Việc xóa
          chạy mỗi ngày một lần, nên dữ liệu có thể còn thêm khoảng một ngày sau
          khi hết hạn.
        </p>
        <p>
          Bản sao lưu cơ sở dữ liệu được tạo trước thời điểm xóa vẫn có thể chứa
          dữ liệu đó cho đến khi bản sao lưu ấy bị xóa.
        </p>
      </PolicySection>

      <PolicySection title="Ai xem được dữ liệu">
        <p>
          Nhân viên của {siteConfig.name} xem yêu cầu của bạn qua trang quản trị
          có đăng nhập, theo ba mức quyền:
        </p>
        <ul className="list-disc space-y-1 pl-6">
          <li>
            Quản trị viên: xem mọi yêu cầu, cập nhật trạng thái và ghi chú nội
            bộ, giao việc cho thợ, quản lý tài khoản nhân viên.
          </li>
          <li>
            Cộng tác viên: xem mọi yêu cầu, gọi điện cho bạn, cập nhật trạng
            thái và ghi chú nội bộ, giao việc cho thợ.
          </li>
          <li>
            Thợ: chỉ xem các yêu cầu được giao cho mình, gồm họ tên, số điện
            thoại, địa chỉ và nội dung yêu cầu, để liên hệ và đến sửa; thợ cập
            nhật tiến độ (đang sửa, hoàn thành). Thợ không xem được ghi chú nội
            bộ. Khi yêu cầu được giao cho người khác, thợ trước đó không xem
            được nữa; yêu cầu đã hoàn thành hoặc đã hủy chỉ còn hiện với thợ
            trong 3 ngày.
          </li>
        </ul>
        <p>
          Tài khoản nhân viên bị khóa mất quyền truy cập ngay. Hệ thống ghi lại
          ai đã đổi trạng thái hoặc giao việc; lịch sử này được lưu cùng yêu cầu
          và bị xóa cùng yêu cầu. Ghi chú nội bộ và lịch sử này cũng là dữ liệu
          bạn có thể yêu cầu xem.
        </p>
        <p>
          Khi nhân viên gọi điện cho bạn, số điện thoại của bạn sẽ có trong nhật
          ký cuộc gọi trên điện thoại của họ.
        </p>
        <p>
          Ngoài trang quản trị, người có quyền truy cập máy chủ, cơ sở dữ liệu
          hoặc bản sao lưu cũng có thể xem dữ liệu: người quản lý kỹ thuật của{" "}
          {siteConfig.name} (ví dụ khi xử lý yêu cầu xem, sửa hoặc xóa dữ liệu
          của bạn) và nhà cung cấp dịch vụ máy chủ nơi đặt hệ thống.
        </p>
      </PolicySection>

      <PolicySection title="Chia sẻ dữ liệu">
        <p>Chúng tôi không bán dữ liệu cá nhân của bạn.</p>
      </PolicySection>

      <PolicySection title="Quyền của bạn">
        <p>
          Bạn có thể yêu cầu xem, chỉnh sửa hoặc xóa dữ liệu cá nhân của mình
          bằng cách gọi hotline {siteConfig.phoneDisplay}. Để tránh người khác
          giả danh bạn, chúng tôi sẽ gọi lại đúng số điện thoại đã dùng khi gửi
          yêu cầu và hỏi lại một vài thông tin trong yêu cầu đó trước khi cung
          cấp, sửa hoặc xóa dữ liệu. Việc sửa thông tin được tính là một lần cập
          nhật yêu cầu.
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
