// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { homeStats, trustChips } from "@/content/home";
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
});
