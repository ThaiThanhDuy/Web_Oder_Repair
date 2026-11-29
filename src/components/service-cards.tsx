import Link from "next/link";
import type { ComponentType, SVGProps } from "react";
import { BoltIcon, CheckIcon, DropletIcon } from "./icons";
import { Section } from "./ui";
import type { ContentCategory } from "@/content/prices";
import { services } from "@/content/services";

// Literal class names so Tailwind can see them.
const THEMES: Record<
  ContentCategory,
  {
    Icon: ComponentType<SVGProps<SVGSVGElement>>;
    card: string;
    stripe: string;
    glow: string;
    tile: string;
    ink: string;
    link: string;
  }
> = {
  electrical: {
    Icon: BoltIcon,
    card: "hover:border-elec focus-within:border-elec",
    stripe: "from-elec to-orange-500",
    glow: "bg-elec/15",
    tile: "from-elec/30 to-elec/10 text-elec-ink ring-elec/40",
    ink: "text-elec-ink",
    link: "bg-elec/15 text-elec-ink group-hover:bg-elec/25",
  },
  plumbing: {
    Icon: DropletIcon,
    card: "hover:border-water focus-within:border-water",
    stripe: "from-water to-brand",
    glow: "bg-water/15",
    tile: "from-water/30 to-water/10 text-water-ink ring-water/40",
    ink: "text-water-ink",
    link: "bg-water/15 text-water-ink group-hover:bg-water/25",
  },
};

const CATEGORIES: readonly ContentCategory[] = ["electrical", "plumbing"];

function ServiceCard({ category }: { category: ContentCategory }) {
  const { navLabel, path, problems } = services[category];
  const { Icon, card, stripe, glow, tile, ink, link } = THEMES[category];

  return (
    <article
      className={`group relative isolate flex h-full flex-col overflow-clip rounded-card border border-line bg-white p-5 shadow-sm transition duration-150 hover:shadow-lg motion-safe:hover:-translate-y-0.5 md:p-7 ${card}`}
    >
      <span
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 h-1.5 bg-linear-to-r ${stripe}`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -top-16 -right-16 -z-10 size-48 rounded-full blur-2xl ${glow}`}
      />
      <div className="flex items-center gap-4">
        <span
          aria-hidden="true"
          className={`flex size-14 shrink-0 items-center justify-center rounded-2xl bg-linear-to-br ring-1 ${tile}`}
        >
          <Icon className="hover-wiggle size-8" />
        </span>
        <h3>{navLabel}</h3>
      </div>
      <ul className="mt-5 mb-6 space-y-3">
        {problems.slice(0, 3).map((problem) => (
          <li key={problem.title} className="flex items-start gap-2.5">
            <CheckIcon className={`mt-1 size-5 shrink-0 ${ink}`} />
            {problem.title}
          </li>
        ))}
      </ul>
      {/* The ::after stretches the link so the whole card is clickable. */}
      <Link
        href={path}
        className={`mt-auto inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-6 font-bold transition-colors duration-150 after:absolute after:inset-0 sm:self-start ${link}`}
      >
        Xem dịch vụ{" "}
        <span className="sr-only">{navLabel.toLocaleLowerCase("vi")}</span>
        <span aria-hidden="true">→</span>
      </Link>
    </article>
  );
}

export function ServiceCards() {
  return (
    <Section>
      <div className="reveal text-center">
        <h2>Chúng tôi sửa gì?</h2>
        <p className="mt-2 text-muted">
          Chọn dịch vụ để xem các sự cố thường gặp.
        </p>
      </div>
      {/* .reveal sits on the <li>: its transform would override the hover lift. */}
      <ul className="mt-8 grid gap-4 md:grid-cols-2 md:gap-6">
        {CATEGORIES.map((category) => (
          <li key={category} className="reveal">
            <ServiceCard category={category} />
          </li>
        ))}
      </ul>
    </Section>
  );
}
