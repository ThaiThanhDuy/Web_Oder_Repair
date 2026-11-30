// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { faq, homeStats, processSteps, trustChips } from "@/content/home";
import { priceList, pricesFor } from "@/content/prices";
import { formatPrice } from "@/lib/format";
import Home from "./page";

const TITLE = "Sửa điện nước tại nhà 24/7";
const ENTRANCE = ".anim-rise, .reveal, .page-enter";

const hero = () => screen.getByRole("region", { name: TITLE });

describe("Home page", () => {
  it("has exactly one main heading", () => {
    render(<Home />);

    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveAccessibleName(TITLE);
  });

  it("has call, booking and Zalo links in the hero", () => {
    render(<Home />);
    const links = within(hero());

    expect(
      links.getByRole("link", { name: "Gọi 0900 000 000" }),
    ).toHaveAttribute("href", "tel:+84900000000");
    expect(links.getByRole("link", { name: "Đặt lịch sửa" })).toHaveAttribute(
      "href",
      "/dat-lich",
    );
    expect(links.getByRole("link", { name: "Nhắn Zalo" })).toHaveAttribute(
      "href",
      "https://zalo.me/0900000000",
    );
    for (const chip of trustChips) {
      expect(links.getByText(chip)).toBeInTheDocument();
    }
  });

  it("never animates in the heading or the hero links", () => {
    render(<Home />);

    for (const element of [
      screen.getByRole("heading", { level: 1 }),
      ...within(hero()).getAllByRole("link"),
    ]) {
      expect(element.closest(ENTRANCE)).toBeNull();
    }
    expect(hero().querySelector(".reveal")).toBeNull();
  });

  it("hides decorative effects from assistive technology", () => {
    render(<Home />);
    const effects = hero().querySelectorAll(
      ".anim-blob, .anim-float, .anim-ping",
    );

    expect(effects).toHaveLength(7);
    for (const effect of effects) {
      expect(effect.closest('[aria-hidden="true"]')).not.toBeNull();
    }
  });

  it("shows every stat and labels only the sample one", () => {
    render(<Home />);

    for (const stat of homeStats) {
      const item = screen.getByText(stat.label).closest("li")!;

      expect(item.querySelector(".sr-only")).toHaveTextContent(
        `${stat.value}${stat.suffix ?? ""}`,
      );
      expect(within(item).queryByText("Mẫu") !== null).toBe(
        stat.sample === true,
      );
    }
    expect(screen.getAllByText("Mẫu")).toHaveLength(1);
  });

  it("shows the sections below the hero in order", () => {
    render(<Home />);

    expect(
      screen
        .getAllByRole("heading", { level: 2 })
        .map((heading) => heading.textContent),
    ).toEqual([
      "Chúng tôi sửa gì?",
      "Thông tin nhanh về dịch vụ",
      "Quy trình 3 bước",
      "Bảng giá tham khảo",
      "Câu hỏi thường gặp",
      "Cần thợ sửa điện nước?",
    ]);
    for (const step of processSteps) {
      expect(
        screen.getByRole("heading", { level: 3, name: step.title }),
      ).toBeInTheDocument();
    }
  });

  it("links each service card to its page", () => {
    render(<Home />);

    expect(
      screen.getByRole("link", { name: "Xem dịch vụ sửa điện" }),
    ).toHaveAttribute("href", "/sua-dien");
    expect(
      screen.getByRole("link", { name: "Xem dịch vụ sửa nước" }),
    ).toHaveAttribute("href", "/sua-nuoc");
  });

  it("previews three labelled sample prices per category", () => {
    render(<Home />);
    const tables = screen.getAllByRole("table");

    expect(tables).toHaveLength(2);
    (["electrical", "plumbing"] as const).forEach((category, index) => {
      const table = within(tables[index]!);

      expect(table.getByText("Giá mẫu")).toBeInTheDocument();
      expect(table.getAllByRole("rowheader")).toHaveLength(3);
      for (const item of pricesFor(category).slice(0, 3)) {
        const row = table.getByText(item.name).closest("tr")!;

        expect(row).toHaveTextContent(formatPrice(item));
        expect(row).toHaveTextContent(`Đơn vị: ${item.unit}`);
      }
    });
    expect(screen.queryByText(priceList.items[3]!.name)).toBeNull();
    expect(
      screen.getByRole("link", { name: "Xem bảng giá đầy đủ" }),
    ).toHaveAttribute("href", "/bang-gia");
  });

  it("renders the FAQ as native disclosure widgets", () => {
    const { container } = render(<Home />);
    const items = container.querySelectorAll("details");

    expect(items).toHaveLength(faq.length);
    faq.forEach(({ q, a }, index) => {
      expect(items[index]!.querySelector("summary")).toHaveTextContent(q);
      expect(items[index]!).toHaveTextContent(a);
    });
  });

  it("never reveals call or booking links on scroll", () => {
    const { container } = render(<Home />);
    const links = container.querySelectorAll(
      'a[href^="tel:"], a[href="/dat-lich"]',
    );

    // Hero + closing band, one call and one booking link each.
    expect(links).toHaveLength(4);
    for (const link of links) {
      expect(link.closest(ENTRANCE)).toBeNull();
    }
    expect(container.querySelector(".reveal")).not.toBeNull();
  });
});
