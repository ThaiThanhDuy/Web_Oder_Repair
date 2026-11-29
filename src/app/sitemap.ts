import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";

// Public, indexable pages. /dat-lich/thanh-cong is noindex and stays out.
const PATHS = [
  "/",
  "/sua-dien",
  "/sua-nuoc",
  "/bang-gia",
  "/dat-lich",
  "/chinh-sach-bao-mat",
];

export default function sitemap(): MetadataRoute.Sitemap {
  return PATHS.map((path) => ({
    // The home URL carries no trailing slash, like siteConfig.url.
    url: path === "/" ? siteConfig.url : siteConfig.url + path,
  }));
}
