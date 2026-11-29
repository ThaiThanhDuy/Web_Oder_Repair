import type { Metadata } from "next";
import { ButtonLink, CallButton } from "@/components/ui";

export const metadata: Metadata = {
  title: "Không tìm thấy trang",
  description: "Trang bạn tìm không tồn tại hoặc đã được chuyển đi.",
  // Replaces the root layout's, so a 404 does not claim the home canonical.
  alternates: {},
};

export default function NotFound() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 text-center md:px-6 md:py-24">
      <p aria-hidden="true" className="text-6xl font-extrabold text-brand">
        404
      </p>
      <h1 className="mt-4 text-balance">Không tìm thấy trang</h1>
      <p className="mt-3 text-lg text-muted">
        Trang bạn tìm không tồn tại hoặc đã được chuyển đi. Nếu đang cần thợ,
        hãy gọi cho chúng tôi.
      </p>
      <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
        <CallButton size="lg" />
        <ButtonLink href="/" variant="outline" size="lg">
          Về trang chủ
        </ButtonLink>
      </div>
    </div>
  );
}
