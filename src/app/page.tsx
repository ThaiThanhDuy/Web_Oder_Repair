import type { Metadata } from "next";
import { Hero } from "@/components/home/hero";
import { Stats } from "@/components/home/stats";
import { ButtonLink, CallButton, Section } from "@/components/ui";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = {
  title: { absolute: `Sửa điện nước tại nhà 24/7 | ${siteConfig.name}` },
  description: siteConfig.description,
  alternates: { canonical: "/" },
};

export default function Home() {
  return (
    <div>
      <Hero />
      <Stats />
      {/* Placeholder CTA: T5 replaces it and adds the other home sections. */}
      <Section tone="deep" className="overflow-x-clip text-center">
        <h2>Cần thợ sửa điện nước?</h2>
        <p className="mt-2 text-sky-100">
          Gọi điện để trao đổi ngay, hoặc gửi yêu cầu đặt lịch.
        </p>
        <div className="mt-6 flex flex-col justify-center gap-4 sm:flex-row">
          <CallButton size="lg" pulse />
          <ButtonLink href="/dat-lich" variant="outline-light" size="lg">
            Đặt lịch sửa
          </ButtonLink>
        </div>
      </Section>
    </div>
  );
}
