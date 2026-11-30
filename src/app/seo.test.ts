import { describe, expect, it } from "vitest";
import { siteConfig } from "@/config/site";
import { metadata as priceListMetadata } from "./(site)/bang-gia/page";
import { metadata as privacyMetadata } from "./(site)/chinh-sach-bao-mat/page";
import { metadata } from "./layout";
import { metadata as notFoundMetadata } from "./not-found";
import robots from "./robots";
import { metadata as electricalMetadata } from "./(site)/sua-dien/page";
import { metadata as plumbingMetadata } from "./(site)/sua-nuoc/page";
import sitemap from "./sitemap";

describe("SEO baseline", () => {
  it("allows the site but disallows /admin and /api/ in robots", () => {
    expect(robots().rules).toEqual({
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/api/"],
    });
  });

  it("points robots to the sitemap", () => {
    expect(robots().sitemap).toBe(`${siteConfig.url}/sitemap.xml`);
  });

  it("lists exactly the six indexable pages in the sitemap", () => {
    expect(sitemap().map((entry) => entry.url)).toEqual([
      siteConfig.url,
      `${siteConfig.url}/sua-dien`,
      `${siteConfig.url}/sua-nuoc`,
      `${siteConfig.url}/bang-gia`,
      `${siteConfig.url}/dat-lich`,
      `${siteConfig.url}/chinh-sach-bao-mat`,
    ]);
  });

  it("keeps the booking success page out of the sitemap", () => {
    expect(sitemap().map((entry) => entry.url)).not.toContain(
      `${siteConfig.url}/dat-lich/thanh-cong`,
    );
  });

  it.each([
    ["/sua-dien", electricalMetadata],
    ["/sua-nuoc", plumbingMetadata],
    ["/bang-gia", priceListMetadata],
    ["/chinh-sach-bao-mat", privacyMetadata],
  ])("gives %s a title, description and canonical", (path, page) => {
    expect(page.title).toBeTruthy();
    expect(page.description).toBeTruthy();
    expect(page.alternates?.canonical).toBe(path);
  });

  it("sets no shared og:url for subpages to inherit", () => {
    expect(metadata.openGraph).not.toHaveProperty("url");
  });

  it("gives the 404 page no canonical URL", () => {
    expect(notFoundMetadata.alternates).toEqual({});
  });

  it("sets metadataBase to the site URL origin", () => {
    expect(String(metadata.metadataBase)).toBe(new URL(siteConfig.url).href);
  });
});
