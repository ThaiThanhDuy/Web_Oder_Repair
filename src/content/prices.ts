// SAMPLE DATA — replace before launch.

export type ContentCategory = "electrical" | "plumbing";

export interface PriceItem {
  id: string;
  category: ContentCategory;
  name: string;
  priceFrom: number;
  priceTo?: number;
  isFrom?: boolean;
  unit: string;
}

export const priceList: {
  isSample: boolean;
  items: readonly PriceItem[];
  notes: readonly string[];
} = {
  isSample: true,
  items: [
    {
      id: "e-check",
      category: "electrical",
      name: "Kiểm tra, xác định lỗi điện",
      priceFrom: 100_000,
      unit: "lần",
    },
    {
      id: "e-short",
      category: "electrical",
      name: "Sửa chập điện, mất điện cục bộ",
      priceFrom: 150_000,
      priceTo: 300_000,
      unit: "lần",
    },
    {
      id: "e-socket",
      category: "electrical",
      name: "Thay ổ cắm, công tắc",
      priceFrom: 60_000,
      unit: "cái",
    },
    {
      id: "e-light",
      category: "electrical",
      name: "Lắp đèn trần, đèn LED",
      priceFrom: 80_000,
      priceTo: 150_000,
      unit: "bộ",
    },
    {
      id: "e-breaker",
      category: "electrical",
      name: "Thay aptomat (CB), cầu dao",
      priceFrom: 150_000,
      unit: "cái",
    },
    {
      id: "e-fan",
      category: "electrical",
      name: "Lắp quạt trần",
      priceFrom: 250_000,
      unit: "cái",
    },
    {
      id: "e-heater",
      category: "electrical",
      name: "Lắp bình nóng lạnh",
      priceFrom: 300_000,
      unit: "bộ",
    },
    {
      id: "e-wire",
      category: "electrical",
      name: "Đi lại dây điện nổi",
      priceFrom: 25_000,
      isFrom: true,
      unit: "mét",
    },
    {
      id: "p-faucet",
      category: "plumbing",
      name: "Sửa, thay vòi nước rò rỉ",
      priceFrom: 100_000,
      unit: "cái",
    },
    {
      id: "p-shower",
      category: "plumbing",
      name: "Thay vòi sen, sen tắm",
      priceFrom: 150_000,
      unit: "bộ",
    },
    {
      id: "p-toilet",
      category: "plumbing",
      name: "Thông tắc bồn cầu",
      priceFrom: 300_000,
      priceTo: 600_000,
      unit: "lần",
    },
    {
      id: "p-drain",
      category: "plumbing",
      name: "Thông tắc cống, ống thoát sàn",
      priceFrom: 350_000,
      isFrom: true,
      unit: "lần",
    },
    {
      id: "p-leak",
      category: "plumbing",
      name: "Dò và sửa rò rỉ ống âm tường",
      priceFrom: 500_000,
      isFrom: true,
      unit: "lần",
    },
    {
      id: "p-pump",
      category: "plumbing",
      name: "Sửa, lắp máy bơm nước",
      priceFrom: 250_000,
      unit: "lần",
    },
    {
      id: "p-sink",
      category: "plumbing",
      name: "Lắp chậu rửa (lavabo, bồn rửa bát)",
      priceFrom: 250_000,
      unit: "bộ",
    },
    {
      id: "p-tank",
      category: "plumbing",
      name: "Vệ sinh bồn chứa nước",
      priceFrom: 400_000,
      unit: "bồn",
    },
  ],
  notes: [
    "Giá tham khảo, chưa gồm vật tư. Thợ báo giá chính xác sau khi kiểm tra.",
    "Phụ phí ngoài giờ (22h–6h): +50.000đ/lần.",
  ],
};

export function pricesFor(category: ContentCategory): PriceItem[] {
  return priceList.items.filter((item) => item.category === category);
}
