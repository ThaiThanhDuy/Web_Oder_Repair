import { SampleBadge } from "./ui";
import type { PriceItem } from "@/content/prices";
import { formatPrice } from "@/lib/format";

// One semantic table at all sizes. overflow-clip rounds the corners without
// creating a scroll box, which would break .reveal on a parent or child.
export function PriceTable({
  items,
  caption,
  showSampleBadge,
}: {
  items: PriceItem[];
  caption: string;
  showSampleBadge: boolean;
}) {
  return (
    <div className="overflow-clip rounded-card border border-line bg-white shadow-sm">
      <table className="w-full border-collapse text-left">
        <caption className="px-4 py-4 text-left text-lg leading-snug font-extrabold text-brand-dark">
          <span className="flex flex-wrap items-center justify-between gap-2">
            {caption}
            {showSampleBadge && <SampleBadge label="Giá mẫu" />}
          </span>
        </caption>
        <thead className="border-y border-line bg-sky-100 text-sm text-brand-dark">
          <tr>
            <th scope="col" className="px-4 py-2 font-bold">
              Hạng mục
            </th>
            <th scope="col" className="px-4 py-2 text-right font-bold">
              Giá
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id} className="even:bg-surface">
              <th scope="row" className="px-4 py-3 font-medium">
                {item.name}
                <span className="block text-sm font-normal text-muted">
                  Đơn vị: {item.unit}
                </span>
              </th>
              {/* On phones a range may wrap between its two amounts. */}
              <td
                className={`px-4 py-3 text-right font-bold text-brand-dark tabular-nums ${item.priceTo === undefined ? "whitespace-nowrap" : "sm:whitespace-nowrap"}`}
              >
                {formatPrice(item)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
