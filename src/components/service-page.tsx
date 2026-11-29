import type { ComponentType, SVGProps } from "react";
import { CtaBand } from "./cta-band";
import { BoltIcon, CheckIcon, ClockIcon, DropletIcon } from "./icons";
import { PriceTable } from "./price-table";
import { ProcessSteps } from "./process-steps";
import { ButtonLink, CallButton, Section } from "./ui";
import { type ContentCategory, priceList, pricesFor } from "@/content/prices";
import { services } from "@/content/services";

// Literal class names so Tailwind can see them.
const THEMES: Record<
  ContentCategory,
  {
    Icon: ComponentType<SVGProps<SVGSVGElement>>;
    tableCaption: string;
    hero: string;
    stripe: string;
    glow: string;
    tile: string;
    ink: string;
    card: string;
  }
> = {
  electrical: {
    Icon: BoltIcon,
    tableCaption: "Giá sửa điện",
    hero: "from-elec/25 via-elec/10 to-white",
    stripe: "from-elec to-orange-500",
    glow: "bg-elec/25",
    tile: "from-elec/30 to-elec/10 text-elec-ink ring-elec/40",
    ink: "text-elec-ink",
    card: "border-t-elec",
  },
  plumbing: {
    Icon: DropletIcon,
    tableCaption: "Giá sửa nước",
    hero: "from-water/25 via-water/10 to-white",
    stripe: "from-water to-brand",
    glow: "bg-water/25",
    tile: "from-water/30 to-water/10 text-water-ink ring-water/40",
    ink: "text-water-ink",
    card: "border-t-water",
  },
};

// First viewport: nothing here animates in. overflow-clip contains the glow and
// the pulse ring without creating a scroll box.
function ServiceHero({ category }: { category: ContentCategory }) {
  const { navLabel, h1, intro } = services[category];
  const { Icon, hero, stripe, glow, tile, ink } = THEMES[category];

  return (
    <section
      aria-labelledby="service-title"
      className={`relative isolate overflow-clip border-b border-line bg-linear-to-br ${hero}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
      >
        <div
          className={`absolute inset-x-0 top-0 h-1.5 bg-linear-to-r ${stripe}`}
        />
        <div
          className={`absolute -top-24 -right-24 size-80 rounded-full blur-3xl ${glow}`}
        />
      </div>
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-10 px-4 py-8 md:px-6 md:py-14">
        <div className="max-w-2xl">
          <p
            className={`inline-flex items-center gap-2 rounded-full bg-white px-4 py-1.5 text-sm font-bold shadow-sm ${ink}`}
          >
            <Icon className="size-4 shrink-0" />
            {navLabel}
          </p>
          <h1 id="service-title" className="mt-4 text-balance">
            {h1}
          </h1>
          <p className="mt-3 text-lg text-muted">{intro}</p>
          <div className="mt-6 flex flex-col gap-4 sm:flex-row">
            <CallButton size="lg" pulse className="shadow-lg" />
            <ButtonLink href="/dat-lich" variant="outline" size="lg">
              <ClockIcon className="size-5 shrink-0" />
              Đặt lịch sửa
            </ButtonLink>
          </div>
        </div>
        <span
          aria-hidden="true"
          className={`mr-8 hidden size-48 shrink-0 rotate-[-6deg] items-center justify-center rounded-[2.5rem] bg-white bg-linear-to-br shadow-xl ring-1 lg:flex ${tile}`}
        >
          <Icon className="size-24" />
        </span>
      </div>
    </section>
  );
}

// No .reveal: this grid starts inside the first viewport.
function ProblemGrid({ category }: { category: ContentCategory }) {
  const { problems } = services[category];
  const { card, ink } = THEMES[category];

  return (
    <Section>
      <h2 className="text-center">Chúng tôi xử lý</h2>
      <ul className="mt-8 grid gap-4 sm:grid-cols-2 md:gap-6 lg:grid-cols-3">
        {problems.map((problem) => (
          <li
            key={problem.title}
            className={`rounded-card border border-t-4 border-line bg-white p-5 shadow-sm ${card}`}
          >
            <h3 className="flex items-start gap-2.5">
              <CheckIcon className={`mt-0.5 size-5 shrink-0 ${ink}`} />
              {problem.title}
            </h3>
            <p className="mt-2 text-muted">{problem.description}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function CategoryPrices({ category }: { category: ContentCategory }) {
  return (
    <Section tone="surface">
      <div className="mx-auto max-w-3xl">
        <h2 className="reveal text-center">Bảng giá tham khảo</h2>
        <div className="reveal mt-8">
          <PriceTable
            items={pricesFor(category)}
            caption={THEMES[category].tableCaption}
            showSampleBadge={priceList.isSample}
          />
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
      </div>
    </Section>
  );
}

export function ServicePage({ category }: { category: ContentCategory }) {
  return (
    <div>
      <ServiceHero category={category} />
      <ProblemGrid category={category} />
      <CategoryPrices category={category} />
      <ProcessSteps />
      <CtaBand />
    </div>
  );
}
