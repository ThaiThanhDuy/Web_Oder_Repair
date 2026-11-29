import { describe, expect, it } from "vitest";
import { siteConfig } from "@/config/site";
import { metadata } from "./layout";
import robots from "./robots";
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

  it("includes the home URL in the sitemap", () => {
    expect(sitemap().map((entry) => entry.url)).toContain(siteConfig.url);
  });

  it("sets metadataBase to the site URL origin", () => {
    expect(String(metadata.metadataBase)).toBe(new URL(siteConfig.url).href);
  });
});
