// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { notFound } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireAdmin } from "@/server/admin/auth";
import { TEST_SESSION } from "@/server/admin/auth.test-helpers";
import {
  getRepairRequest,
  type RequestDetail,
} from "@/server/admin/requests-repo";
import AdminRequestPage, { dynamic } from "./page";

vi.mock("next/navigation", () => ({ notFound: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/admin/auth", () => ({
  requireAdmin: vi.fn(),
  endAdminSession: vi.fn(),
}));
vi.mock("@/server/admin/requests-repo", () => ({
  getRepairRequest: vi.fn(),
}));
vi.mock("@/server/admin/requests-write-repo", () => ({
  updateRepairRequest: vi.fn(),
}));

const ID = "3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c";
const REQUEST: RequestDetail = {
  id: ID,
  createdAt: new Date("2026-11-30T07:05:00Z"),
  customerName: "Nguyễn Văn An",
  phone: "+84912345678",
  address: "12 phố Huế, Hà Nội",
  serviceCategory: "plumbing",
  urgency: "urgent",
  preferredTime: null,
  status: "contacted",
  description: "Vỡ ống <b>nước</b>\ntầng 2",
  adminNote: "Mang thang",
  consentAt: new Date("2026-11-30T07:05:00Z"),
  updatedAt: new Date("2026-11-30T09:30:00Z"),
  version: "2026-11-30T09:30:00.000000Z",
  assigneeName: null,
  assignee: null,
  timeline: [
    {
      kind: "status",
      fromStatus: "new",
      toStatus: "contacted",
      actorName: null,
      at: new Date("2026-11-30T09:30:00Z"),
    },
    {
      kind: "status",
      fromStatus: null,
      toStatus: "new",
      actorName: null,
      at: new Date("2026-11-30T07:05:00Z"),
    },
  ],
};

async function renderPage(id = ID) {
  return render(await AdminRequestPage({ params: Promise.resolve({ id }) }));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(requireAdmin).mockResolvedValue(TEST_SESSION);
  vi.mocked(notFound).mockImplementation(() => {
    throw new Error("not-found");
  });
  vi.mocked(getRepairRequest).mockResolvedValue(REQUEST);
});

describe("admin request page", () => {
  it("is always dynamic", () => {
    expect(dynamic).toBe("force-dynamic");
  });

  it("checks the session before reading any data", async () => {
    await renderPage();

    expect(requireAdmin).toHaveBeenCalledBefore(vi.mocked(getRepairRequest));
    expect(getRepairRequest).toHaveBeenCalledExactlyOnceWith(ID, {
      kind: "all",
    });
  });

  it("reads no data without a session", async () => {
    vi.mocked(requireAdmin).mockRejectedValue(new Error("redirect:login"));

    await expect(renderPage()).rejects.toThrow("redirect:login");

    expect(getRepairRequest).not.toHaveBeenCalled();
  });

  it.each(["abc", "1", `${ID}'`, ""])(
    "answers 404 for the id %j without a query",
    async (id) => {
      await expect(renderPage(id)).rejects.toThrow("not-found");

      expect(getRepairRequest).not.toHaveBeenCalled();
    },
  );

  it("answers 404 for an unknown id", async () => {
    vi.mocked(getRepairRequest).mockResolvedValue(null);

    await expect(renderPage()).rejects.toThrow("not-found");
  });

  it("shows the summary with a one-tap call and a way back", async () => {
    await renderPage();

    expect(
      screen.getByRole("heading", { level: 1, name: "Nguyễn Văn An" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Gọi 0912 345 678" }),
    ).toHaveAttribute("href", "tel:+84912345678");
    expect(screen.getByRole("link", { name: "‹ Danh sách" })).toHaveAttribute(
      "href",
      "/admin",
    );
    expect(screen.getByText("Gấp")).toBeInTheDocument();
    expect(screen.getByText(/Gửi lúc/)).toHaveTextContent(
      "Gửi lúc 14:05 30/11/2026",
    );
    expect(screen.getByText(/Cập nhật lần cuối/)).toHaveTextContent(
      "Cập nhật lần cuối: 16:30 30/11/2026",
    );
  });

  it("lists the request fields, rendering customer text as text", async () => {
    const { container } = await renderPage();

    const info = screen.getByRole("region", { name: "Thông tin yêu cầu" });
    const terms = within(info)
      .getAllByRole("term")
      .map((term) => term.textContent);
    expect(terms).toEqual([
      "Dịch vụ",
      "Mức độ",
      "Thời gian mong muốn",
      "Địa chỉ",
      "Mô tả",
      "Đồng ý liên hệ lúc",
    ]);
    const values = within(info)
      .getAllByRole("definition")
      .map((definition) => definition.textContent);
    expect(values).toEqual([
      "Nước",
      "Gấp — càng sớm càng tốt",
      "—",
      "12 phố Huế, Hà Nội",
      "Vỡ ống <b>nước</b>\ntầng 2",
      "14:05 30/11/2026",
    ]);
    expect(container.querySelector("b")).toBeNull();
  });

  it("shows a dash for a missing description", async () => {
    vi.mocked(getRepairRequest).mockResolvedValue({
      ...REQUEST,
      description: null,
      preferredTime: "Sáng thứ Bảy",
    });

    await renderPage();

    const info = screen.getByRole("region", { name: "Thông tin yêu cầu" });
    const values = within(info)
      .getAllByRole("definition")
      .map((definition) => definition.textContent);
    expect(values.slice(2, 5)).toEqual([
      "Sáng thứ Bảy",
      "12 phố Huế, Hà Nội",
      "—",
    ]);
  });

  it("has the update form filled with the stored data", async () => {
    const { container } = await renderPage();

    const update = screen.getByRole("region", { name: "Cập nhật" });
    expect(
      within(update).getByRole("radio", { name: "Đã liên hệ" }),
    ).toBeChecked();
    expect(within(update).getByRole("textbox")).toHaveValue("Mang thang");
    expect(container.querySelector('input[name="id"]')).toHaveValue(ID);
    expect(container.querySelector('input[name="version"]')).toHaveValue(
      REQUEST.version,
    );
  });

  it("shows the status history newest first", async () => {
    await renderPage();

    const history = screen.getByRole("region", { name: "Lịch sử trạng thái" });
    const items = within(history).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "Mới → Đã liên hệ16:30 30/11/2026",
      "Tạo yêu cầu · Mới14:05 30/11/2026",
    ]);
  });
});
