import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LocalBusinessJsonLd } from "./local-business-jsonld";

const config = vi.hoisted(() => ({ isSample: true, name: "" }));

vi.mock("@/config/site", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/config/site")>();
  return {
    siteConfig: {
      ...original.siteConfig,
      get isSample() {
        return config.isSample;
      },
      get name() {
        return config.name;
      },
    },
  };
});

const OPEN_TAG = '<script type="application/ld+json">';
const CLOSE_TAG = "</script>";

function renderPayload(): string {
  const html = renderToStaticMarkup(<LocalBusinessJsonLd />);

  expect(html.startsWith(OPEN_TAG)).toBe(true);
  expect(html.endsWith(CLOSE_TAG)).toBe(true);
  return html.slice(OPEN_TAG.length, -CLOSE_TAG.length);
}

beforeEach(() => {
  config.isSample = true;
  config.name = "Điện Nước Thật";
});

describe("LocalBusinessJsonLd", () => {
  it("renders nothing while the business info is sample data", () => {
    expect(renderToStaticMarkup(<LocalBusinessJsonLd />)).toBe("");
  });

  it("publishes only name, contact, area and 24/7 hours when real", () => {
    config.isSample = false;
    const data = JSON.parse(renderPayload());

    expect(data).toEqual({
      "@context": "https://schema.org",
      "@type": ["Electrician", "Plumber"],
      name: "Điện Nước Thật",
      url: "https://example.com",
      telephone: "+84900000000",
      areaServed: "Hà Nội và vùng lân cận",
      openingHoursSpecification: {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: [
          "Monday",
          "Tuesday",
          "Wednesday",
          "Thursday",
          "Friday",
          "Saturday",
          "Sunday",
        ],
        opens: "00:00",
        closes: "23:59",
      },
    });
    for (const key of ["offers", "priceRange", "aggregateRating", "review"]) {
      expect(data).not.toHaveProperty(key);
    }
  });

  it("cannot be closed early by a value containing a script tag", () => {
    config.isSample = false;
    config.name = "</script><script>alert(1)</script>";
    const payload = renderPayload();

    expect(payload).not.toContain("<");
    expect(JSON.parse(payload).name).toBe(config.name);
  });
});
