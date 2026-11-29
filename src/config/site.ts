// Public business info (not secret).
// Values marked PLACEHOLDER must be replaced with real ones before launch.
export const siteConfig = {
  name: "Điện Nước 24/7", // PLACEHOLDER brand
  description:
    "Dịch vụ sửa chữa, lắp đặt điện nước tại nhà 24/7. Gọi là có thợ.",
  url: "https://example.com", // PLACEHOLDER, no trailing slash
  locale: "vi_VN",
  phoneDisplay: "0900 000 000", // PLACEHOLDER
  phoneE164: "+84900000000", // PLACEHOLDER
  zaloPhone: "0900000000", // PLACEHOLDER
  isSample: true as boolean, // PLACEHOLDER flag: true until real info is filled in
  serviceArea: "Hà Nội và vùng lân cận", // PLACEHOLDER
  hours: "24/7",
} as const;

export type SiteConfig = typeof siteConfig;
