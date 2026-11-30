// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SiteLayout from "@/app/(site)/layout";
import Template from "@/app/(site)/template";
import RootLayout from "@/app/layout";
import { StickyCallBar } from "./call-bar";
import { SiteChrome } from "./site-chrome";
import { SiteFooter } from "./site-footer";
import { SampleBanner, SiteHeader } from "./site-header";

const flags = vi.hoisted(() => ({ isSample: true }));

vi.mock("@/config/site", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/config/site")>();
  return {
    siteConfig: {
      ...original.siteConfig,
      get isSample() {
        return flags.isSample;
      },
    },
  };
});

const TEL = 'a[href="tel:+84900000000"]';
const ZALO = 'a[href="https://zalo.me/0900000000"]';
const BANNER_TEXT =
  "Bản xem thử: số điện thoại, giá và nội dung trên trang là thông tin MẪU, chưa phải thông tin thật.";
const ANIMATED = '.page-enter, .reveal, [class*="anim-"]';

beforeEach(() => {
  flags.isSample = true;
});

describe("SampleBanner", () => {
  it("shows the sample notice when the site is a sample", () => {
    render(<SampleBanner />);

    expect(screen.getByText(BANNER_TEXT)).toBeInTheDocument();
  });

  it("renders nothing once the info is real", () => {
    flags.isSample = false;
    const { container } = render(<SampleBanner />);

    expect(container).toBeEmptyDOMElement();
  });
});

describe("SiteHeader", () => {
  it("has a call link whose name includes the number", () => {
    const { container } = render(<SiteHeader />);

    expect(container.querySelector(TEL)).toHaveAccessibleName(
      "Gọi 0900 000 000",
    );
  });

  it("links to the main pages", () => {
    render(<SiteHeader />);
    const nav = screen.getByRole("navigation", { name: "Điều hướng chính" });

    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.getAttribute("href")),
    ).toEqual(["/", "/sua-dien", "/sua-nuoc", "/bang-gia", "/dat-lich"]);
  });

  it("has no entrance animation", () => {
    const { container } = render(<SiteHeader />);

    expect(container.querySelector(ANIMATED)).toBeNull();
  });
});

describe("StickyCallBar", () => {
  it("has call and Zalo links", () => {
    const { container } = render(<StickyCallBar />);

    expect(container.querySelector(TEL)).toHaveAccessibleName(
      "Gọi 0900 000 000",
    );
    expect(container.querySelector(ZALO)).toHaveTextContent("Zalo");
  });

  it("has no entrance animation", () => {
    const { container } = render(<StickyCallBar />);

    expect(container.querySelector(ANIMATED)).toBeNull();
  });
});

describe("SiteFooter", () => {
  it("links to the privacy policy, hotline and Zalo", () => {
    const { container } = render(<SiteFooter />);

    expect(
      screen.getByRole("link", { name: "Chính sách bảo mật" }),
    ).toHaveAttribute("href", "/chinh-sach-bao-mat");
    expect(container.querySelector(TEL)).toBeInTheDocument();
    expect(container.querySelector(ZALO)).toBeInTheDocument();
    expect(container.querySelector(ANIMATED)).toBeNull();
  });

  it("shows the sample note only for sample info", () => {
    const { unmount } = render(<SiteFooter />);
    expect(screen.getByText(/thông tin\s+MẪU/)).toBeInTheDocument();
    unmount();

    flags.isSample = false;
    render(<SiteFooter />);
    expect(screen.queryByText(/MẪU/)).not.toBeInTheDocument();
  });
});

describe("page shell", () => {
  it("wraps only page content in the page transition", () => {
    const html = renderToStaticMarkup(
      <SiteChrome>
        <Template>
          <p id="content">content</p>
        </Template>
      </SiteChrome>,
    );
    const doc = new DOMParser().parseFromString(html, "text/html");

    expect(doc.querySelector('a[href="#main"]')?.textContent).toBe(
      "Bỏ qua đến nội dung",
    );
    expect(doc.querySelectorAll("main")).toHaveLength(1);
    expect(doc.querySelector("main#main > .page-enter > #content")).not.toBe(
      null,
    );
    expect(doc.querySelectorAll(".page-enter")).toHaveLength(1);
  });

  it("gives (site) pages the public chrome", () => {
    const child = <p id="content">content</p>;

    expect(renderToStaticMarkup(<SiteLayout>{child}</SiteLayout>)).toBe(
      renderToStaticMarkup(<SiteChrome>{child}</SiteChrome>),
    );
  });

  it("keeps the root layout free of public chrome", () => {
    const html = renderToStaticMarkup(
      <RootLayout>
        <p id="content">content</p>
      </RootLayout>,
    );
    const doc = new DOMParser().parseFromString(html, "text/html");

    expect(doc.documentElement.getAttribute("lang")).toBe("vi");
    expect(doc.querySelector("main")).toBeNull();
    expect(doc.body.children).toHaveLength(1);
    expect(doc.querySelector("body > #content")).not.toBeNull();
  });
});
