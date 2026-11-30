import type { PriceItem } from "@/content/prices";

const vndNumber = new Intl.NumberFormat("vi-VN");

// Fixed zone and hour cycle: the server's own time zone must not matter.
const vnDateTime = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

/** "14:05 30/11/2026" in Vietnam time. Assembled by hand from the parts. */
export function formatDateTimeVn(date: Date): string {
  const parts: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = {};
  for (const { type, value } of vnDateTime.formatToParts(date)) {
    parts[type] = value;
  }
  return `${parts.hour}:${parts.minute} ${parts.day}/${parts.month}/${parts.year}`;
}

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
