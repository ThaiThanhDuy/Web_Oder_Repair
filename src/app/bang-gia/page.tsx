import type { Metadata } from "next";
import type { ComponentType, SVGProps } from "react";
import { AlertIcon, BoltIcon, DropletIcon } from "@/components/icons";
import { PriceTable } from "@/components/price-table";
import { Section } from "@/components/ui";
import { type ContentCategory, priceList, pricesFor } from "@/content/prices";

export const metadata: Metadata = {
  title: "Bảng giá sửa điện nước",
  description:
    "Bảng giá tham khảo sửa điện, sửa nước tại nhà: ổ cắm, đèn, quạt, thông tắc, rò rỉ, máy bơm. Thợ báo giá sau khi kiểm tra.",
  alternates: { canonical: "/bang-gia" },
};

// Literal class names so Tailwind can see them.
const GROUPS: readonly {
  id: "dien" | "nuoc";
  category: ContentCategory;
  tone: "white" | "surface";
  heading: string;
  caption: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  tile: string;
  chip: string;
}[] = [
  {
    id: "dien",
    category: "electrical",
    tone: "white",
    heading: "Sửa điện",
    caption: "Giá sửa điện",
    Icon: BoltIcon,
    tile: "bg-elec/15 text-elec-ink",
    chip: "border-elec bg-elec/15 text-elec-ink hover:bg-elec/25",
  },
  {
    id: "nuoc",
    category: "plumbing",
    tone: "surface",
    heading: "Sửa nước",
    caption: "Giá sửa nước",
    Icon: DropletIcon,
    tile: "bg-water/15 text-water-ink",
    chip: "border-water bg-water/15 text-water-ink hover:bg-water/25",
  },
];

// No .reveal on this page: the prices are what visitors came to read, and the
// first table starts inside the first viewport.
export default function PriceListPage() {
  return (
    <div>
      <div className="border-b border-line bg-linear-to-br from-sky-100 to-white">
        <div className="mx-auto max-w-6xl px-4 py-8 md:px-6 md:py-12">
          <div className="mx-auto max-w-3xl">
            <h1 className="text-balance">Bảng giá sửa điện nước</h1>
            <p className="mt-3 text-lg text-muted">
              Giá cho các hạng mục sửa điện, sửa nước tại nhà thường gặp.
            </p>
            <div className="mt-4 flex gap-3 rounded-card border border-line bg-white p-4 shadow-sm">
              <AlertIcon className="mt-0.5 size-5 shrink-0 text-brand" />
              <ul className="space-y-1">
                {priceList.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </div>
            <nav aria-label="Chọn nhóm giá" className="mt-5">
              <ul className="flex flex-wrap gap-3">
                {GROUPS.map(({ id, heading, Icon, chip }) => (
                  <li key={id}>
                    <a
                      href={`#${id}`}
                      className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-5 font-bold transition duration-150 active:scale-[.98] ${chip}`}
                    >
                      <Icon className="size-5 shrink-0" />
                      {heading}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
        </div>
      </div>

      {GROUPS.map(({ id, category, tone, heading, caption, Icon, tile }) => (
        // scroll-mt clears the sticky header, which exists from md up.
        <Section key={id} id={id} tone={tone} className="md:scroll-mt-24">
          <div className="mx-auto max-w-3xl">
            <h2 className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${tile}`}
              >
                <Icon className="size-6" />
              </span>
              {heading}
            </h2>
            <div className="mt-6">
              <PriceTable
                items={pricesFor(category)}
                caption={caption}
                showSampleBadge={priceList.isSample}
              />
            </div>
          </div>
        </Section>
      ))}
    </div>
  );
}
