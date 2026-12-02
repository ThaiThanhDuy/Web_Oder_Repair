// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { REQUEST_STATUSES, type RequestStatus } from "@/lib/booking";
import { Pagination } from "./pagination";
import { AdminHeader } from "./admin-header";
import { RequestCard, type RequestCardData } from "./request-card";
import { StatusBadge, UrgentBadge } from "./status-badge";
import { StatusFilter } from "./status-filter";

const COUNTS: Record<RequestStatus, number> = {
  new: 5,
  contacted: 4,
  scheduled: 2,
  in_progress: 1,
  done: 30,
  cancelled: 3,
};

const LABELS: Record<RequestStatus, string> = {
  new: "Mới",
  contacted: "Đã liên hệ",
  scheduled: "Đã hẹn lịch",
  in_progress: "Đang sửa",
  done: "Hoàn thành",
  cancelled: "Đã hủy",
};

const ID = "3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c";
const DETAIL = `/admin/yeu-cau/${ID}`;

const REQUEST: RequestCardData = {
  id: ID,
  createdAt: new Date("2026-11-30T07:05:00Z"),
  customerName: "Nguyễn Văn An",
  phone: "+84912345678",
  address: "12 ngõ 3 phố Huế, Hai Bà Trưng, Hà Nội",
  serviceCategory: "electrical",
  urgency: "scheduled",
  preferredTime: "Sáng thứ Bảy",
  status: "new",
};

function renderCard(overrides: Partial<RequestCardData> = {}) {
  return render(
    <ul>
      <RequestCard request={{ ...REQUEST, ...overrides }} />
    </ul>,
  );
}

describe("AdminHeader", () => {
  it.each([
    ["admin", "An Quản · Quản trị viên"],
    ["collaborator", "An Quản · Cộng tác viên"],
    ["technician", "An Quản · Thợ"],
  ] as const)("shows the name and role of a %s", (role, text) => {
    render(<AdminHeader user={{ displayName: "An Quản", role }} />);

    expect(screen.getByText(text)).toHaveClass("truncate");
    expect(
      screen.getByRole("button", { name: "Đăng xuất" }),
    ).toBeInTheDocument();
  });
});

describe("StatusFilter", () => {
  it("renders only the given filters", () => {
    render(
      <StatusFilter
        active="done"
        counts={COUNTS}
        filters={["open", "done", "cancelled", "all"]}
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Lọc theo trạng thái" });

    expect(
      within(nav)
        .getAllByRole("link")
        .map((chip) => chip.textContent),
    ).toEqual([
      "Đang xử lý · 12",
      "Hoàn thành · 30",
      "Đã hủy · 3",
      "Tất cả · 45",
    ]);
  });
});

describe("StatusBadge", () => {
  it.each(REQUEST_STATUSES)("shows the label for %s", (status) => {
    const { container } = render(<StatusBadge status={status} />);

    expect(container).toHaveTextContent(LABELS[status]);
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });
});

describe("UrgentBadge", () => {
  it("shows only for urgent requests", () => {
    const { container, rerender } = render(<UrgentBadge urgency="urgent" />);
    expect(container).toHaveTextContent("Gấp");

    rerender(<UrgentBadge urgency="scheduled" />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("StatusFilter", () => {
  function chips() {
    const nav = screen.getByRole("navigation", { name: "Lọc theo trạng thái" });
    return within(nav).getAllByRole("link");
  }

  it("renders eight chips in order with their counts", () => {
    render(<StatusFilter active="open" counts={COUNTS} />);

    expect(chips().map((chip) => chip.textContent)).toEqual([
      "Đang xử lý · 12",
      "Mới · 5",
      "Đã liên hệ · 4",
      "Đã hẹn lịch · 2",
      "Đang sửa · 1",
      "Hoàn thành · 30",
      "Đã hủy · 3",
      "Tất cả · 45",
    ]);
  });

  it("links each chip to page 1 of its filter", () => {
    render(<StatusFilter active="done" counts={COUNTS} />);

    expect(chips().map((chip) => chip.getAttribute("href"))).toEqual([
      "/admin",
      "/admin?status=new",
      "/admin?status=contacted",
      "/admin?status=scheduled",
      "/admin?status=in_progress",
      "/admin?status=done",
      "/admin?status=cancelled",
      "/admin?status=all",
    ]);
  });

  it.each([
    ["open", "Đang xử lý · 12"],
    ["cancelled", "Đã hủy · 3"],
    ["all", "Tất cả · 45"],
  ] as const)("marks only the %s chip as current", (active, text) => {
    render(<StatusFilter active={active} counts={COUNTS} />);

    const current = chips().filter(
      (chip) => chip.getAttribute("aria-current") === "page",
    );
    expect(current.map((chip) => chip.textContent)).toEqual([text]);
  });

  // jsdom has no layout, so this guards the classes: the pinned chip keeps a
  // far-right filter on screen without JS, and snapping would hide chips.
  it("pins only the active chip, in a row without scroll snapping", () => {
    const { container } = render(
      <StatusFilter active="cancelled" counts={COUNTS} />,
    );

    const pinned = chips().filter((chip) => chip.classList.contains("sticky"));
    expect(pinned.map((chip) => chip.textContent)).toEqual(["Đã hủy · 3"]);
    expect(pinned[0]).toHaveClass("inset-x-4");
    expect(container.innerHTML).not.toContain("snap-");
  });
});

describe("RequestCard", () => {
  it("has exactly one link to the detail page, named after the customer", () => {
    const { container } = renderCard();

    const links = container.querySelectorAll(`a[href="${DETAIL}"]`);
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAccessibleName("Nguyễn Văn An");
  });

  it("has a call link that is not nested in the detail link", () => {
    const { container } = renderCard();

    const call = screen.getByRole("link", { name: "Gọi 0912 345 678" });
    expect(call).toHaveAttribute("href", "tel:+84912345678");
    expect(call.parentElement?.closest("a")).toBeNull();
    expect(container.querySelector("a a")).toBeNull();
    expect(screen.getAllByRole("link")).toHaveLength(2);
  });

  it("shows the VN time, category, preferred time and address", () => {
    const { container } = renderCard();

    const time = container.querySelector("time");
    expect(time).toHaveTextContent("14:05 30/11/2026");
    expect(time).toHaveAttribute("datetime", "2026-11-30T07:05:00.000Z");
    expect(screen.getByText("Điện")).toBeInTheDocument();
    expect(container).toHaveTextContent("Điện · Sáng thứ Bảy");
    expect(screen.getByText(REQUEST.address)).toBeInTheDocument();
  });

  it("leaves out the separator without a preferred time", () => {
    const { container } = renderCard({
      serviceCategory: "plumbing",
      preferredTime: null,
    });

    expect(screen.getByText("Nước")).toBeInTheDocument();
    expect(container).not.toHaveTextContent("·");
  });

  it("shows the assignee only when asked to", () => {
    const { container, unmount } = renderCard({ assigneeName: "Thợ Bình" });
    expect(container).not.toHaveTextContent("Thợ:");
    unmount();

    const shown = render(
      <ul>
        <RequestCard
          request={{ ...REQUEST, assigneeName: "Thợ Bình" }}
          showAssignee
        />
      </ul>,
    );
    expect(shown.container).toHaveTextContent(
      "Điện · Sáng thứ Bảy · Thợ: Thợ Bình",
    );
  });

  it("says Chưa giao for an unassigned request when showing assignees", () => {
    const { container } = render(
      <ul>
        <RequestCard
          request={{ ...REQUEST, assigneeName: null }}
          showAssignee
        />
      </ul>,
    );

    expect(container).toHaveTextContent("Điện · Sáng thứ Bảy · Chưa giao");
  });

  it("shows Gấp only when urgent", () => {
    renderCard({ urgency: "urgent" });
    expect(screen.getByText("Gấp")).toBeInTheDocument();
  });

  it("has no Gấp badge for a scheduled request", () => {
    renderCard({ urgency: "scheduled" });
    expect(screen.queryByText("Gấp")).toBeNull();
  });

  it.each(REQUEST_STATUSES)("shows the status label for %s", (status) => {
    renderCard({ status });

    expect(screen.getByText(LABELS[status])).toBeInTheDocument();
  });

  it("renders user input as text, never as HTML", () => {
    const { container } = renderCard({
      customerName: "<img src=x>",
      address: "<b>đậm</b>",
    });

    expect(container.querySelector("img, b")).toBeNull();
    expect(screen.getByText("<b>đậm</b>")).toBeInTheDocument();
  });
});

describe("Pagination", () => {
  const PREVIOUS = "‹ Trang trước";
  const NEXT = "Trang sau ›";

  function hrefOf(name: string) {
    return screen.getByRole("link", { name }).getAttribute("href");
  }

  it("is hidden on a single page", () => {
    const { container } = render(
      <Pagination filter="open" page={1} hasNext={false} />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("offers only the next page on page 1", () => {
    render(<Pagination filter="done" page={1} hasNext />);

    expect(screen.getByText("Trang 1")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: PREVIOUS })).toBeNull();
    expect(hrefOf(NEXT)).toBe("/admin?status=done&page=2");
  });

  it("keeps the status in both directions", () => {
    render(<Pagination filter="all" page={3} hasNext />);

    expect(hrefOf(PREVIOUS)).toBe("/admin?status=all&page=2");
    expect(hrefOf(NEXT)).toBe("/admin?status=all&page=4");
  });

  it("offers only the previous page on the last page", () => {
    render(<Pagination filter="new" page={2} hasNext={false} />);

    expect(screen.getByText("Trang 2")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: NEXT })).toBeNull();
    expect(hrefOf(PREVIOUS)).toBe("/admin?status=new");
  });

  it("leaves the default filter out of the URL", () => {
    render(<Pagination filter="open" page={2} hasNext />);

    expect(hrefOf(PREVIOUS)).toBe("/admin");
    expect(hrefOf(NEXT)).toBe("/admin?page=3");
  });
});
