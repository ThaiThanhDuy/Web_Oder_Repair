import { describe, expect, it } from "vitest";
import { formatPrice, formatVnd } from "@/lib/format";
import { faq, homeStats, processSteps, trustChips } from "./home";
import { priceList, pricesFor, type PriceItem } from "./prices";
import { services } from "./services";

function collectStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value !== "object" || value === null) return [];
  return Object.values(value).flatMap(collectStrings);
}

describe("priceList", () => {
  it("is flagged as sample data", () => {
    expect(priceList.isSample).toBe(true);
  });

  it("has unique ids", () => {
    const ids = priceList.items.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("has positive prices and ordered ranges", () => {
    for (const item of priceList.items) {
      expect(item.priceFrom, item.id).toBeGreaterThan(0);
      if (item.priceTo !== undefined) {
        expect(item.priceTo, item.id).toBeGreaterThan(item.priceFrom);
      }
    }
  });

  it.each(["electrical", "plumbing"] as const)(
    "has at least 6 %s items",
    (category) => {
      const items = pricesFor(category);
      expect(items.length).toBeGreaterThanOrEqual(6);
      expect(items.every((item) => item.category === category)).toBe(true);
    },
  );
});

describe("formatVnd", () => {
  it("groups thousands and appends the currency sign", () => {
    expect(formatVnd(150_000)).toBe("150.000đ");
  });
});

describe("formatPrice", () => {
  const base: PriceItem = {
    id: "x",
    category: "electrical",
    name: "x",
    priceFrom: 60_000,
    unit: "cái",
  };

  it("formats a single price", () => {
    expect(formatPrice(base)).toBe("60.000đ");
  });

  it("formats a range", () => {
    expect(formatPrice({ ...base, priceFrom: 150_000, priceTo: 300_000 })).toBe(
      "150.000đ – 300.000đ",
    );
  });

  it('formats a starting price with "Từ"', () => {
    expect(formatPrice({ ...base, priceFrom: 350_000, isFrom: true })).toBe(
      "Từ 350.000đ",
    );
  });
});

describe("services", () => {
  it.each(["electrical", "plumbing"] as const)(
    "describes 6 %s problems",
    (category) => {
      expect(services[category].category).toBe(category);
      expect(services[category].problems).toHaveLength(6);
    },
  );
});

describe("homeStats", () => {
  it("includes the number of price items", () => {
    expect(homeStats.map((stat) => stat.value)).toContain(
      priceList.items.length,
    );
  });

  it("only shows service facts or stats flagged as sample", () => {
    const facts = [
      `24|giờ mỗi ngày`,
      `7|ngày mỗi tuần`,
      `${priceList.items.length}|hạng mục có giá niêm yết`,
    ];
    for (const stat of homeStats) {
      const isFact = facts.includes(`${stat.value}|${stat.label}`);
      expect(isFact || stat.sample === true, stat.label).toBe(true);
    }
  });
});

describe("content copy", () => {
  const strings = collectStrings({
    priceList,
    services,
    homeStats,
    trustChips,
    processSteps,
    faq,
  }).map((text) => text.normalize("NFC").toLowerCase());

  it.each(["đánh giá", "khách hàng hài lòng", "năm kinh nghiệm", "★"])(
    'never contains "%s"',
    (banned) => {
      expect(strings.filter((text) => text.includes(banned))).toEqual([]);
    },
  );
});
