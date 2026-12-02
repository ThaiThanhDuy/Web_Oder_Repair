// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ServicePage } from "./service-page";
import PriceListPage from "@/app/(site)/bang-gia/page";
import PrivacyPolicyPage from "@/app/(site)/chinh-sach-bao-mat/page";
import ErrorPage from "@/app/(site)/error";
import NotFound from "@/app/not-found";
import ElectricalRoute from "@/app/(site)/sua-dien/page";
import PlumbingRoute from "@/app/(site)/sua-nuoc/page";
import { priceList, pricesFor } from "@/content/prices";
import { services } from "@/content/services";
import { formatPrice } from "@/lib/format";

const CATEGORIES = ["electrical", "plumbing"] as const;
const ENTRANCE = ".anim-rise, .reveal, .page-enter";

function expectPriceRows(
  table: HTMLElement,
  category: (typeof CATEGORIES)[number],
) {
  const items = pricesFor(category);

  expect(within(table).getAllByRole("rowheader")).toHaveLength(items.length);
  for (const item of items) {
    const row = within(table).getByText(item.name).closest("tr")!;

    expect(row).toHaveTextContent(formatPrice(item));
    expect(row).toHaveTextContent(`Đơn vị: ${item.unit}`);
  }
}

describe.each(CATEGORIES)("ServicePage (%s)", (category) => {
  const service = services[category];

  it("has one main heading and the intro", () => {
    render(<ServicePage category={category} />);

    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent(service.h1);
    expect(screen.getByText(service.intro)).toBeInTheDocument();
  });

  it("shows all six problems", () => {
    render(<ServicePage category={category} />);

    expect(service.problems).toHaveLength(6);
    for (const problem of service.problems) {
      expect(
        screen.getByRole("heading", { level: 3, name: problem.title }),
      ).toBeInTheDocument();
      expect(screen.getByText(problem.description)).toBeInTheDocument();
    }
  });

  it("shows only its own price rows, labelled as sample", () => {
    render(<ServicePage category={category} />);
    const tables = screen.getAllByRole("table");

    expect(tables).toHaveLength(1);
    expectPriceRows(tables[0]!, category);
    expect(within(tables[0]!).getByText("Giá mẫu")).toBeInTheDocument();
  });

  it("offers call and booking links in the hero without animating them", () => {
    render(<ServicePage category={category} />);
    const hero = screen.getByRole("region", { name: service.h1 });
    const call = within(hero).getByRole("link", { name: "Gọi 0900 000 000" });
    const booking = within(hero).getByRole("link", { name: "Đặt lịch sửa" });

    expect(call).toHaveAttribute("href", "tel:+84900000000");
    expect(booking).toHaveAttribute("href", "/dat-lich");
    for (const element of [
      screen.getByRole("heading", { level: 1 }),
      call,
      booking,
    ]) {
      expect(element.closest(ENTRANCE)).toBeNull();
    }
    expect(hero.querySelector(".reveal")).toBeNull();
  });

  it("never reveals call or booking links on scroll", () => {
    const { container } = render(<ServicePage category={category} />);
    const links = container.querySelectorAll(
      'a[href^="tel:"], a[href="/dat-lich"]',
    );

    // Hero + closing band, one call and one booking link each.
    expect(links).toHaveLength(4);
    for (const link of links) {
      expect(link.closest(ENTRANCE)).toBeNull();
    }
  });
});

describe("Service routes", () => {
  it.each([
    ["electrical", ElectricalRoute],
    ["plumbing", PlumbingRoute],
  ] as const)("renders the %s page", (category, Route) => {
    render(<Route />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      services[category].h1,
    );
  });
});

describe("Price list page", () => {
  it("has one main heading and every note", () => {
    render(<PriceListPage />);

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    for (const note of priceList.notes) {
      expect(screen.getByText(note)).toBeInTheDocument();
    }
  });

  it("links anchor chips to the two sections", () => {
    const { container } = render(<PriceListPage />);
    const chips = within(
      screen.getByRole("navigation", { name: "Chọn nhóm giá" }),
    ).getAllByRole("link");

    expect(chips.map((chip) => chip.getAttribute("href"))).toEqual([
      "#dien",
      "#nuoc",
    ]);
    for (const id of ["dien", "nuoc"]) {
      expect(container.querySelector(`section#${id}`)).not.toBeNull();
    }
  });

  it("shows each category in its section with the sample label", () => {
    const { container } = render(<PriceListPage />);

    expect(screen.getAllByRole("table")).toHaveLength(2);
    expect(screen.getAllByText("Giá mẫu")).toHaveLength(2);
    (["dien", "nuoc"] as const).forEach((id, index) => {
      const section = container.querySelector<HTMLElement>(`section#${id}`)!;

      expectPriceRows(within(section).getByRole("table"), CATEGORIES[index]!);
    });
  });
});

describe("Privacy policy page", () => {
  it("has one main heading and the legal review notice with a badge", () => {
    render(<PrivacyPolicyPage />);

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByText("Mẫu")).toBeInTheDocument();
    expect(screen.getByText(/^Bản mẫu —/)).toHaveTextContent(
      "Bản mẫu — chủ doanh nghiệp cần rà soát theo quy định pháp luật về bảo vệ dữ liệu cá nhân.",
    );
  });

  it("says who can see the data, in a section before data sharing", () => {
    render(<PrivacyPolicyPage />);
    const titles = screen
      .getAllByRole("heading", { level: 2 })
      .map((heading) => heading.textContent);
    const heading = screen.getByRole("heading", {
      level: 2,
      name: "Ai xem được dữ liệu",
    });
    const section = heading.closest("section");

    expect(titles.indexOf("Ai xem được dữ liệu")).toBe(
      titles.indexOf("Chia sẻ dữ liệu") - 1,
    );
    for (const sentence of [
      "Nhân viên của Điện Nước 24/7 xem yêu cầu của bạn qua trang quản trị có đăng nhập, theo ba mức quyền:",
      "Quản trị viên: xem mọi yêu cầu, cập nhật trạng thái và ghi chú nội bộ, giao việc cho thợ, quản lý tài khoản nhân viên.",
      "Cộng tác viên: xem mọi yêu cầu, gọi điện cho bạn, cập nhật trạng thái và ghi chú nội bộ, giao việc cho thợ.",
      "Thợ: chỉ xem các yêu cầu được giao cho mình, gồm họ tên, số điện thoại, địa chỉ và nội dung yêu cầu, để liên hệ và đến sửa; thợ cập nhật tiến độ (đang sửa, hoàn thành).",
      "Thợ không xem được ghi chú nội bộ.",
      "Khi yêu cầu được giao cho người khác, thợ trước đó không xem được nữa; yêu cầu đã hoàn thành hoặc đã hủy chỉ còn hiện với thợ trong 3 ngày.",
      "Tài khoản nhân viên bị khóa mất quyền truy cập ngay.",
      "Hệ thống ghi lại ai đã đổi trạng thái hoặc giao việc; lịch sử này được lưu cùng yêu cầu và bị xóa cùng yêu cầu.",
      "Ghi chú nội bộ và lịch sử này cũng là dữ liệu bạn có thể yêu cầu xem.",
      "Khi nhân viên gọi điện cho bạn, số điện thoại của bạn sẽ có trong nhật ký cuộc gọi trên điện thoại của họ.",
      "Ngoài trang quản trị, người có quyền truy cập máy chủ, cơ sở dữ liệu hoặc bản sao lưu cũng có thể xem dữ liệu: người quản lý kỹ thuật của Điện Nước 24/7 (ví dụ khi xử lý yêu cầu xem, sửa hoặc xóa dữ liệu của bạn) và nhà cung cấp dịch vụ máy chủ nơi đặt hệ thống.",
    ]) {
      expect(section).toHaveTextContent(sentence);
    }
    expect(section).toHaveTextContent("Quản trị viên:");
    expect(section!.querySelectorAll("li")).toHaveLength(3);
    expect(screen.queryByText(/Chỉ người quản lý/)).not.toBeInTheDocument();
  });

  it("states retention, no selling and the hotline for data requests", () => {
    const { container } = render(<PrivacyPolicyPage />);

    for (const phrase of [
      "kể từ lần cập nhật gần nhất",
      "xóa hẳn",
      "bản sao lưu",
      "gọi lại đúng số điện thoại",
      "không ghi nhật ký truy cập",
    ]) {
      // Case-insensitive: the backup paragraph starts with "Bản sao lưu".
      expect(container.textContent?.toLowerCase()).toContain(phrase);
    }
    expect(container).not.toHaveTextContent("sau khi yêu cầu hoàn tất");
    expect(container).toHaveTextContent(
      "(ví dụ: khi đổi trạng thái, giao việc cho thợ hoặc sửa thông tin theo đề nghị của bạn)",
    );
    expect(container).not.toHaveTextContent("Chỉ người quản lý");
    expect(container).toHaveTextContent("không bán dữ liệu cá nhân");
    expect(container).toHaveTextContent(
      "xem, chỉnh sửa hoặc xóa dữ liệu cá nhân của mình bằng cách gọi hotline 0900 000 000",
    );
  });
});

describe("Not found page", () => {
  it("is in Vietnamese and links home and to the hotline", () => {
    render(<NotFound />);
    // Scoped to main: the chrome around it has its own call links.
    const main = within(screen.getByRole("main"));

    expect(main.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Không tìm thấy trang",
    );
    expect(main.getByRole("link", { name: "Về trang chủ" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(
      main.getByRole("link", { name: "Gọi 0900 000 000" }),
    ).toHaveAttribute("href", "tel:+84900000000");
  });

  it("keeps the public chrome around itself", () => {
    render(<NotFound />);

    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
    expect(
      screen.getByRole("complementary", { name: "Liên hệ nhanh" }),
    ).toBeInTheDocument();
  });
});

describe("Error boundary", () => {
  it("offers retry, call and Zalo", () => {
    const retry = vi.fn();
    render(<ErrorPage retry={retry} />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Đã có lỗi xảy ra",
    );
    expect(
      screen.getByRole("link", { name: "Gọi 0900 000 000" }),
    ).toHaveAttribute("href", "tel:+84900000000");
    expect(screen.getByRole("link", { name: "Nhắn Zalo" })).toHaveAttribute(
      "href",
      "https://zalo.me/0900000000",
    );

    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(retry).toHaveBeenCalledOnce();
  });
});
