// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { notFound } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listActiveTechnicians } from "@/server/admin/accounts-repo";
import { requireAdmin } from "@/server/admin/auth";
import { TEST_SESSION } from "@/server/admin/auth.test-helpers";
import {
  getJob,
  getRepairRequest,
  type JobDetail,
  type RequestDetail,
} from "@/server/admin/requests-repo";
import AdminRequestPage, { dynamic } from "./page";

vi.mock("next/navigation", () => ({ notFound: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/admin/auth", () => ({
  requireAdmin: vi.fn(),
  endAdminSession: vi.fn(),
}));
vi.mock("@/server/admin/accounts-repo", () => ({
  listActiveTechnicians: vi.fn(),
}));
vi.mock("@/server/admin/requests-repo", () => ({
  getJob: vi.fn(),
  getRepairRequest: vi.fn(),
}));
vi.mock("@/server/admin/requests-write-repo", () => ({
  assignRequest: vi.fn(),
  updateJobProgress: vi.fn(),
  updateRepairRequest: vi.fn(),
}));

const ID = "3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c";
const TECH = {
  id: "22222222-2222-4222-8222-222222222222",
  displayName: "Thợ An",
};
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
  vi.mocked(listActiveTechnicians).mockResolvedValue([TECH]);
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

  it("shows the history newest first, without actors on legacy events", async () => {
    await renderPage();

    const history = screen.getByRole("region", { name: "Lịch sử" });
    const items = within(history).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "Mới → Đã liên hệ16:30 30/11/2026",
      "Tạo yêu cầu · Mới14:05 30/11/2026",
    ]);
  });

  it("names the actor and describes assignments", async () => {
    const at = new Date("2026-11-30T09:30:00Z");
    vi.mocked(getRepairRequest).mockResolvedValue({
      ...REQUEST,
      timeline: [
        {
          kind: "assignment",
          fromName: "An",
          toName: "Bình",
          actorName: "Lan",
          at,
        },
        {
          kind: "assignment",
          fromName: null,
          toName: "An",
          actorName: null,
          at,
        },
        {
          kind: "assignment",
          fromName: "An",
          toName: null,
          actorName: "Lan",
          at,
        },
        {
          kind: "status",
          fromStatus: "new",
          toStatus: "done",
          actorName: "Lan",
          at,
        },
        {
          kind: "status",
          fromStatus: null,
          toStatus: "new",
          actorName: null,
          at,
        },
      ],
    });

    await renderPage();

    const history = screen.getByRole("region", { name: "Lịch sử" });
    expect(
      within(history)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "Giao lại: An → Bình16:30 30/11/2026 · Lan",
      "Giao cho An16:30 30/11/2026 · Hệ thống",
      "Bỏ giao An16:30 30/11/2026 · Lan",
      "Mới → Hoàn thành16:30 30/11/2026 · Lan",
      "Tạo yêu cầu · Mới16:30 30/11/2026",
    ]);
  });

  describe("assignment card", () => {
    const card = () => screen.getByRole("region", { name: "Giao việc" });

    it("sits between the update form and the history", async () => {
      await renderPage();

      expect(
        screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
      ).toEqual(["Thông tin yêu cầu", "Cập nhật", "Giao việc", "Lịch sử"]);
    });

    it("shows unassigned with the form and the technicians", async () => {
      await renderPage();

      expect(card()).toHaveTextContent("Chưa giao");
      const select = within(card()).getByRole("combobox", {
        name: "Giao cho thợ",
      });
      expect(select).toHaveValue("");
      expect(
        within(select).getByRole("option", { name: "Thợ An" }),
      ).toBeInTheDocument();
      const form = card().querySelector("form");
      expect(form?.querySelector('input[name="id"]')).toHaveValue(ID);
      expect(form?.querySelector('input[name="version"]')).toHaveValue(
        REQUEST.version,
      );
    });

    it("shows the current assignee", async () => {
      vi.mocked(getRepairRequest).mockResolvedValue({
        ...REQUEST,
        assignee: { ...TECH, disabled: false },
      });

      await renderPage();

      expect(card()).toHaveTextContent("Đang giao: Thợ An");
      expect(
        within(card()).getByRole("combobox", { name: "Giao cho thợ" }),
      ).toHaveValue(TECH.id);
    });

    it("marks a locked assignee", async () => {
      vi.mocked(getRepairRequest).mockResolvedValue({
        ...REQUEST,
        assignee: { id: "c", displayName: "Thợ Cũ", disabled: true },
      });

      await renderPage();

      expect(card()).toHaveTextContent("Đang giao: Thợ Cũ (đã khóa)");
      expect(
        within(card()).getByRole("option", { name: "Thợ Cũ (đã khóa)" }),
      ).toBeInTheDocument();
    });

    it("offers account creation to an admin when there are no technicians", async () => {
      vi.mocked(listActiveTechnicians).mockResolvedValue([]);

      await renderPage();

      expect(card()).toHaveTextContent("Chưa có tài khoản thợ nào.");
      expect(
        within(card()).getByRole("link", { name: "Thêm tài khoản" }),
      ).toHaveAttribute("href", "/admin/tai-khoan/moi");
      expect(within(card()).queryByRole("combobox")).toBeNull();
    });

    it("does not offer account creation to a collaborator", async () => {
      vi.mocked(requireAdmin).mockResolvedValue({
        ...TEST_SESSION,
        role: "collaborator",
      });
      vi.mocked(listActiveTechnicians).mockResolvedValue([]);

      await renderPage();

      expect(card()).toHaveTextContent("Chưa có tài khoản thợ nào.");
      expect(within(card()).queryByRole("link")).toBeNull();
    });
  });

  it("does not read a job for an admin or collaborator", async () => {
    await renderPage();

    expect(getJob).not.toHaveBeenCalled();
  });
});

describe("technician job view", () => {
  const JOB: JobDetail = {
    id: ID,
    createdAt: REQUEST.createdAt,
    customerName: REQUEST.customerName,
    phone: REQUEST.phone,
    address: REQUEST.address,
    serviceCategory: REQUEST.serviceCategory,
    urgency: REQUEST.urgency,
    preferredTime: null,
    status: "scheduled",
    description: REQUEST.description,
    version: REQUEST.version,
  };
  const TECH_SESSION = {
    ...TEST_SESSION,
    accountId: "22222222-2222-4222-8222-222222222222",
    role: "technician" as const,
  };

  beforeEach(() => {
    vi.mocked(requireAdmin).mockResolvedValue(TECH_SESSION);
    vi.mocked(getJob).mockResolvedValue(JOB);
  });

  it("reads only the job, scoped to the technician", async () => {
    await renderPage();

    expect(requireAdmin).toHaveBeenCalledBefore(vi.mocked(getJob));
    expect(getJob).toHaveBeenCalledExactlyOnceWith(ID, {
      kind: "assigned",
      accountId: TECH_SESSION.accountId,
    });
    expect(getRepairRequest).not.toHaveBeenCalled();
    expect(listActiveTechnicians).not.toHaveBeenCalled();
  });

  it("answers 404 for a job that is not theirs or not visible", async () => {
    vi.mocked(getJob).mockResolvedValue(null);

    await expect(renderPage()).rejects.toThrow("not-found");
  });

  it("answers 404 for a junk id without a query", async () => {
    await expect(renderPage("abc")).rejects.toThrow("not-found");

    expect(getJob).not.toHaveBeenCalled();
  });

  it("shows the job, a call button and a way back", async () => {
    await renderPage();

    expect(
      screen.getByRole("heading", { level: 1, name: "Nguyễn Văn An" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Gọi 0912 345 678" }),
    ).toHaveAttribute("href", "tel:+84912345678");
    expect(
      screen.getByRole("link", { name: "‹ Việc được giao" }),
    ).toHaveAttribute("href", "/admin");
    expect(screen.getByText(/Gọi khách trước khi đến/)).toBeInTheDocument();
  });

  it("hides the note, history, assignment, update form and consent time", async () => {
    const { container } = await renderPage();

    const info = screen.getByRole("region", { name: "Thông tin yêu cầu" });
    expect(
      within(info)
        .getAllByRole("term")
        .map((term) => term.textContent),
    ).toEqual(["Dịch vụ", "Mức độ", "Thời gian mong muốn", "Địa chỉ", "Mô tả"]);
    expect(
      screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
    ).toEqual(["Thông tin yêu cầu", "Tiến độ"]);
    expect(container).not.toHaveTextContent(/Mang thang|Lịch sử|Cập nhật/);
    expect(container.querySelector('input[name="status"]')).toBeNull();
    expect(container.querySelector("textarea")).toBeNull();
    expect(container).not.toHaveTextContent("Cập nhật lần cuối");
  });

  it.each([
    ["new", ["Bắt đầu sửa"]],
    ["contacted", ["Bắt đầu sửa"]],
    ["scheduled", ["Bắt đầu sửa"]],
    ["in_progress", ["Đã sửa xong"]],
    ["done", ["Chưa xong, sửa tiếp"]],
  ] as const)("offers the allowed moves from %s", async (status, labels) => {
    vi.mocked(getJob).mockResolvedValue({ ...JOB, status });

    await renderPage();

    const progress = screen.getByRole("region", { name: "Tiến độ" });
    expect(
      within(progress)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(labels);
  });

  it("posts the id, version and target status", async () => {
    vi.mocked(getJob).mockResolvedValue({ ...JOB, status: "in_progress" });

    await renderPage();

    const form = screen
      .getByRole("region", { name: "Tiến độ" })
      .querySelector("form");
    expect(form?.querySelector('input[name="id"]')).toHaveValue(ID);
    expect(form?.querySelector('input[name="version"]')).toHaveValue(
      JOB.version,
    );
    expect(form?.querySelector('input[name="to"]')).toHaveValue("done");
  });

  it("offers nothing for a cancelled job", async () => {
    vi.mocked(getJob).mockResolvedValue({ ...JOB, status: "cancelled" });

    await renderPage();

    const progress = screen.getByRole("region", { name: "Tiến độ" });
    expect(within(progress).queryByRole("button")).toBeNull();
    expect(progress).toHaveTextContent("Yêu cầu đã hủy, không cần cập nhật.");
  });
});
