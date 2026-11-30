import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";
import { metadata as adminMetadata } from "./admin/layout";

describe("next.config", () => {
  // `next dev` would otherwise print the booking action's arguments, which
  // include the customer's name and address.
  it("keeps Server Function arguments out of the dev log", () => {
    expect(nextConfig.logging).toMatchObject({ serverFunctions: false });
  });

  // The meta tag overrides the header in the browser, so they must agree. With
  // "no-referrer" in either one, forms post `Origin: null` and Next rejects them.
  it("sets the same referrer policy in the admin metadata", () => {
    expect(adminMetadata.referrer).toBe("strict-origin");
  });

  it.each(["/admin", "/admin/:path*"])(
    "keeps %s out of search results and Referer headers",
    async (source) => {
      const rules = await nextConfig.headers!();
      const index = rules.findIndex((rule) => rule.source === source);

      expect(rules[index]?.headers).toEqual(
        expect.arrayContaining([
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "strict-origin" },
        ]),
      );
      // After the global entry, so that its Referrer-Policy wins.
      expect(index).toBeGreaterThan(
        rules.findIndex((rule) => rule.source === "/:path*"),
      );
    },
  );
});
