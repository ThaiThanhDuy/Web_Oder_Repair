import type { Metadata } from "next";
import { CtaBand } from "@/components/cta-band";
import { FaqList } from "@/components/faq-list";
import { Hero } from "@/components/home/hero";
import { Stats } from "@/components/home/stats";
import { PriceTable } from "@/components/price-table";
import { ProcessSteps } from "@/components/process-steps";
import { ServiceCards } from "@/components/service-cards";
import { ButtonLink, Section } from "@/components/ui";
import { priceList, pricesFor } from "@/content/prices";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = {
  title: { absolute: `Sửa điện nước tại nhà 24/7 | ${siteConfig.name}` },
  description: siteConfig.description,
  alternates: { canonical: "/" },
};

const PREVIEW_TABLES = [
  { category: "electrical", caption: "Giá sửa điện" },
  { category: "plumbing", caption: "Giá sửa nước" },
] as const;

function PricePreview() {
  return (
    <Section tone="surface">
      <h2 className="reveal text-center">Bảng giá tham khảo</h2>
      <div className="mt-8 grid items-start gap-4 md:gap-6 lg:grid-cols-2">
        {PREVIEW_TABLES.map(({ category, caption }) => (
          <div key={category} className="reveal">
            <PriceTable
              items={pricesFor(category).slice(0, 3)}
              caption={caption}
              showSampleBadge={priceList.isSample}
            />
          </div>
        ))}
      </div>
      <ul className="mt-4 space-y-1 text-center text-sm text-muted">
        {priceList.notes.map((note) => (
          <li key={note}>{note}</li>
        ))}
      </ul>
      <div className="mt-6 flex justify-center">
        <ButtonLink href="/bang-gia" variant="primary">
          Xem bảng giá đầy đủ
          <span aria-hidden="true">→</span>
        </ButtonLink>
      </div>
    </Section>
  );
}

export default function Home() {
  return (
    <div>
      <Hero />
      <ServiceCards />
      <Stats />
      <ProcessSteps />
      <PricePreview />
      <FaqList />
      <CtaBand />
    </div>
  );
}
