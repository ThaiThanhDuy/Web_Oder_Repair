// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RequestStatus } from "@/lib/booking";
import { requireAdmin } from "@/server/admin/auth";
import { TEST_SESSION } from "@/server/admin/auth.test-helpers";
import {
  countRequestsByStatus,
  listRepairRequests,
  type RequestListItem,
} from "@/server/admin/requests-repo";
import AdminPage, { dynamic } from "./page";

vi.mock("@/server/admin/auth", () => ({
  requireAdmin: vi.fn(),
  endAdminSession: vi.fn(),
}));
vi.mock("@/server/admin/requests-repo", () => ({
  listRepairRequests: vi.fn(),
  countRequestsByStatus: vi.fn(),
}));

const COUNTS: Record<RequestStatus, number> = {
  new: 5,
  contacted: 4,
  scheduled: 2,
  in_progress: 1,
  done: 30,
  cancelled: 3,
};

function item(id: string, customerName: string): RequestListItem {
  return {
    id,
    createdAt: new Date("2026-11-30T07:05:00Z"),
    customerName,
    phone: "+84912345678",
    address: "12 phố Huế, Hà Nội",
    serviceCategory: "electrical",
    urgency: "urgent",
    preferredTime: null,
    status: "new",
    assigneeName: null,
  };
}

const AN = item("3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c", "Nguyễn Văn An");
const BINH = item("7a1c2d3e-4b5f-4a6b-9c8d-0e1f2a3b4c5d", "Trần Thị Bình");
const ITEMS = [AN, BINH];
const ALL = { kind: "all" };

type SearchParams = Record<string, string | string[] | undefined>;

async function renderPage(searchParams: SearchParams = {}) {
  return render(
    await AdminPage({ searchParams: Promise.resolve(searchParams) }),
  );
}

function hrefOf(name: string) {
  return screen.getByRole("link", { name }).getAttribute("href");
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(requireAdmin).mockResolvedValue(TEST_SESSION);
  vi.mocked(listRepairRequests).mockResolvedValue({
    items: ITEMS,
    hasNext: false,
  });
  vi.mocked(countRequestsByStatus).mockResolvedValue(COUNTS);
});

describe("admin list page", () => {
  it("is always dynamic", () => {
    expect(dynamic).toBe("force-dynamic");
  });

  it("checks the session before reading any data", async () => {
    await renderPage();

    expect(requireAdmin).toHaveBeenCalledBefore(vi.mocked(listRepairRequests));
    expect(requireAdmin).toHaveBeenCalledBefore(
      vi.mocked(countRequestsByStatus),
    );
  });

  it("reads no data without a session", async () => {
    vi.mocked(requireAdmin).mockRejectedValue(new Error("redirect:login"));

    await expect(renderPage()).rejects.toThrow("redirect:login");

    expect(listRepairRequests).not.toHaveBeenCalled();
    expect(countRequestsByStatus).not.toHaveBeenCalled();
  });

  it("waits for the session before it starts the queries", async () => {
    let allow: () => void = () => {};
    vi.mocked(requireAdmin).mockReturnValue(
      new Promise((resolve) => {
        allow = () => resolve(TEST_SESSION);
      }),
    );

    const page = renderPage();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(listRepairRequests).not.toHaveBeenCalled();
    expect(countRequestsByStatus).not.toHaveBeenCalled();

    allow();
    await page;
    expect(listRepairRequests).toHaveBeenCalledOnce();
  });

  it("lists the open requests of page 1 by default", async () => {
    await renderPage();

    expect(listRepairRequests).toHaveBeenCalledExactlyOnceWith(
      { filter: "open", page: 1 },
      ALL,
    );
  });

  it("passes the status and page from the URL", async () => {
    await renderPage({ status: "done", page: "3" });

    expect(listRepairRequests).toHaveBeenCalledExactlyOnceWith(
      { filter: "done", page: 3 },
      ALL,
    );
  });

  it("falls back to the defaults for junk in the URL", async () => {
    await renderPage({ status: "junk", page: "0" });

    expect(listRepairRequests).toHaveBeenCalledExactlyOnceWith(
      { filter: "open", page: 1 },
      ALL,
    );
  });

  it("renders the heading, one card per request and chip counts", async () => {
    await renderPage();

    expect(
      screen.getByRole("heading", { level: 1, name: "Yêu cầu sửa chữa" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(hrefOf("Nguyễn Văn An")).toBe(`/admin/yeu-cau/${AN.id}`);
    expect(hrefOf("Trần Thị Bình")).toBe(`/admin/yeu-cau/${BINH.id}`);

    const filters = screen.getByRole("navigation", {
      name: "Lọc theo trạng thái",
    });
    expect(
      within(filters).getByRole("link", { name: "Đang xử lý · 12" }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      within(filters).getByRole("link", { name: "Tất cả · 45" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Phân trang" })).toBeNull();
    expect(screen.queryByText(/Không có yêu cầu nào/)).toBeNull();
  });

  it("shows pagination that keeps the status", async () => {
    vi.mocked(listRepairRequests).mockResolvedValue({
      items: ITEMS,
      hasNext: true,
    });

    await renderPage({ status: "new", page: "2" });

    expect(hrefOf("‹ Trang trước")).toBe("/admin?status=new");
    expect(hrefOf("Trang sau ›")).toBe("/admin?status=new&page=3");
  });

  it("has the admin header and a log-out-everywhere button", async () => {
    await renderPage();

    expect(
      screen.getByText("Chủ cửa hàng · Quản trị viên"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Đăng xuất" }),
    ).toBeInTheDocument();

    const account = screen.getByRole("region", { name: "Tài khoản" });
    expect(account).toHaveTextContent(
      "Đăng xuất tài khoản này trên mọi điện thoại và máy tính.",
    );
    const button = within(account).getByRole("button", {
      name: "Đăng xuất mọi thiết bị",
    });
    expect(button).toHaveAttribute("type", "submit");
    expect(button.closest("form")).not.toBeNull();
  });
});

describe("admin list page without items", () => {
  const EMPTY = "Không có yêu cầu nào trong mục này.";
  const BEYOND = "Trang này không có yêu cầu.";

  beforeEach(() => {
    vi.mocked(listRepairRequests).mockResolvedValue({
      items: [],
      hasNext: false,
    });
  });

  it("offers all requests when a filter is empty", async () => {
    await renderPage({ status: "scheduled" });

    expect(screen.getByText(EMPTY)).toBeInTheDocument();
    expect(hrefOf("Xem tất cả")).toBe("/admin?status=all");
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByText(BEYOND)).toBeNull();
    expect(
      screen.getByRole("region", { name: "Tài khoản" }),
    ).toBeInTheDocument();
  });

  it("has no 'show all' link on the 'all' filter", async () => {
    await renderPage({ status: "all" });

    expect(screen.getByText(EMPTY)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Xem tất cả" })).toBeNull();
  });

  it.each([
    [{ page: "2" }, "/admin"],
    [{ status: "all", page: "9" }, "/admin?status=all"],
  ])("links a page beyond the end (%o) to page 1", async (params, href) => {
    await renderPage(params);

    expect(screen.getByText(BEYOND)).toBeInTheDocument();
    expect(hrefOf("Về trang đầu")).toBe(href);
    expect(screen.queryByText(EMPTY)).toBeNull();
    expect(screen.queryByRole("link", { name: "Xem tất cả" })).toBeNull();
  });
});

const COLLAB_SESSION = {
  ...TEST_SESSION,
  displayName: "Cộng Tác",
  role: "collaborator" as const,
};
const TECH_SESSION = {
  ...TEST_SESSION,
  accountId: "22222222-2222-4222-8222-222222222222",
  displayName: "Thợ An",
  role: "technician" as const,
};
const TECH_SCOPE = { kind: "assigned", accountId: TECH_SESSION.accountId };

describe("admin list page by role", () => {
  beforeEach(() => {
    vi.mocked(listRepairRequests).mockResolvedValue({
      items: [{ ...AN, assigneeName: "Thợ Bình" }, BINH],
      hasNext: false,
    });
  });

  function chipLabels() {
    const nav = screen.getByRole("navigation", { name: "Lọc theo trạng thái" });
    return within(nav)
      .getAllByRole("link")
      .map((chip) => chip.textContent);
  }

  it.each([
    ["admin", TEST_SESSION, "Chủ cửa hàng · Quản trị viên"],
    ["collaborator", COLLAB_SESSION, "Cộng Tác · Cộng tác viên"],
  ])(
    "shows %s all requests with eight chips and assignees",
    async (_r, session, who) => {
      vi.mocked(requireAdmin).mockResolvedValue(session);

      await renderPage();

      expect(listRepairRequests).toHaveBeenCalledExactlyOnceWith(
        { filter: "open", page: 1 },
        ALL,
      );
      expect(countRequestsByStatus).toHaveBeenCalledExactlyOnceWith(ALL);
      expect(screen.getByText(who)).toBeInTheDocument();
      expect(
        screen.getByRole("heading", { level: 1, name: "Yêu cầu sửa chữa" }),
      ).toBeInTheDocument();
      expect(chipLabels()).toHaveLength(8);
      expect(screen.getByText(/Thợ: Thợ Bình/)).toBeInTheDocument();
      expect(screen.getByText(/Chưa giao/)).toBeInTheDocument();
    },
  );

  it("links the change-password page for every role, accounts only for admin", async () => {
    await renderPage();
    const account = screen.getByRole("region", { name: "Tài khoản" });
    expect(
      within(account).getByRole("link", { name: "Đổi mật khẩu" }),
    ).toHaveAttribute("href", "/admin/doi-mat-khau");
    expect(
      within(account).getByRole("link", { name: "Quản lý tài khoản" }),
    ).toHaveAttribute("href", "/admin/tai-khoan");
  });

  it("hides the accounts link from a collaborator", async () => {
    vi.mocked(requireAdmin).mockResolvedValue(COLLAB_SESSION);

    await renderPage();

    const account = screen.getByRole("region", { name: "Tài khoản" });
    expect(
      within(account).getByRole("link", { name: "Đổi mật khẩu" }),
    ).toBeInTheDocument();
    expect(
      within(account).queryByRole("link", { name: "Quản lý tài khoản" }),
    ).toBeNull();
  });

  describe("technician", () => {
    beforeEach(() => {
      vi.mocked(requireAdmin).mockResolvedValue(TECH_SESSION);
    });

    it("reads with the assigned scope and shows the job list chrome", async () => {
      await renderPage();

      expect(listRepairRequests).toHaveBeenCalledExactlyOnceWith(
        { filter: "open", page: 1 },
        TECH_SCOPE,
      );
      expect(countRequestsByStatus).toHaveBeenCalledExactlyOnceWith(TECH_SCOPE);
      expect(screen.getByText("Thợ An · Thợ")).toBeInTheDocument();
      expect(
        screen.getByRole("heading", { level: 1, name: "Việc được giao" }),
      ).toBeInTheDocument();
      expect(chipLabels()).toEqual([
        "Đang xử lý · 12",
        "Hoàn thành · 30",
        "Đã hủy · 3",
        "Tất cả · 45",
      ]);
    });

    it("shows no assignee text and no accounts link", async () => {
      await renderPage();

      expect(screen.queryByText(/Thợ: /)).toBeNull();
      expect(screen.queryByText(/Chưa giao/)).toBeNull();
      const account = screen.getByRole("region", { name: "Tài khoản" });
      expect(
        within(account).getByRole("link", { name: "Đổi mật khẩu" }),
      ).toBeInTheDocument();
      expect(
        within(account).queryByRole("link", { name: "Quản lý tài khoản" }),
      ).toBeNull();
    });

    it("falls back to open for a filter technicians do not have", async () => {
      await renderPage({ status: "new" });

      expect(listRepairRequests).toHaveBeenCalledExactlyOnceWith(
        { filter: "open", page: 1 },
        TECH_SCOPE,
      );
    });

    it("keeps an allowed filter", async () => {
      await renderPage({ status: "done" });

      expect(listRepairRequests).toHaveBeenCalledExactlyOnceWith(
        { filter: "done", page: 1 },
        TECH_SCOPE,
      );
    });

    it("has its own empty state", async () => {
      vi.mocked(listRepairRequests).mockResolvedValue({
        items: [],
        hasNext: false,
      });

      await renderPage();

      expect(
        screen.getByText("Chưa có việc nào được giao cho bạn."),
      ).toBeInTheDocument();
    });
  });
});
