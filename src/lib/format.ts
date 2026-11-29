import type { PriceItem } from "@/content/prices";

const vndNumber = new Intl.NumberFormat("vi-VN");

export function formatVnd(n: number): string {
  return `${vndNumber.format(n)}đ`;
}

export function formatPrice(item: PriceItem): string {
  if (item.isFrom) return `Từ ${formatVnd(item.priceFrom)}`;
  if (item.priceTo !== undefined) {
    return `${formatVnd(item.priceFrom)} – ${formatVnd(item.priceTo)}`;
  }
  return formatVnd(item.priceFrom);
}
