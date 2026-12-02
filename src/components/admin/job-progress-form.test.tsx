// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { RequestStatus } from "@/lib/booking";
import type { ProgressFormState } from "@/lib/staff";
import { JobProgressForm } from "./job-progress-form";

const ID = "3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c";
const VERSION = "2026-11-30T07:05:00.000001Z";

type Action = Parameters<typeof JobProgressForm>[0]["action"];

function setup(
  result: ProgressFormState,
  status: RequestStatus = "scheduled",
  to: RequestStatus = "in_progress",
) {
  const action = vi.fn<Action>().mockResolvedValue(result);
  const view = render(
    <JobProgressForm
      action={action}
      id={ID}
      version={VERSION}
      status={status}
      to={to}
    />,
  );
  return { action, ...view };
}

const button = () => screen.getByRole("button");

async function press() {
  await act(async () => button().click());
}

describe("JobProgressForm", () => {
  it("sends the id, version and target as hidden fields", async () => {
    const { action, container } = setup({ status: "saved" });

    expect(container.querySelector('input[name="id"]')).toHaveValue(ID);
    expect(container.querySelector('input[name="version"]')).toHaveValue(
      VERSION,
    );
    expect(container.querySelector('input[name="to"]')).toHaveValue(
      "in_progress",
    );
    await press();

    const fd = action.mock.calls[0]![1];
    expect(Object.fromEntries(fd.entries())).toEqual({
      id: ID,
      version: VERSION,
      to: "in_progress",
    });
  });

  it("starts the work with the primary button", () => {
    setup({ status: "idle" });

    expect(button()).toHaveTextContent("Bắt đầu sửa");
    expect(button()).toHaveClass("bg-brand");
  });

  it("finishes with the green button", () => {
    setup({ status: "idle" }, "in_progress", "done");

    expect(button()).toHaveTextContent("Đã sửa xong");
    expect(button()).toHaveClass("bg-emerald-700");
  });

  it("reopens with the outline button", () => {
    setup({ status: "idle" }, "done", "in_progress");

    expect(button()).toHaveTextContent("Chưa xong, sửa tiếp");
    expect(button()).toHaveClass("border-2");
    expect(button()).not.toHaveClass("bg-brand");
  });

  it("shows no alert before a post", () => {
    setup({ status: "idle" });

    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("confirms a saved move", async () => {
    setup({ status: "saved" });
    await press();

    expect(screen.getByRole("status")).toHaveTextContent(
      "Đã cập nhật tiến độ.",
    );
  });

  it.each([
    [
      "conflict",
      "Yêu cầu vừa được cập nhật ở nơi khác. Trạng thái mới nhất đã được tải lại.",
    ],
    [
      "not_allowed",
      "Không thể chuyển sang trạng thái này từ trạng thái hiện tại.",
    ],
    ["not_found", "Việc này không còn được giao cho bạn."],
    ["server_error", "Không lưu được do lỗi máy chủ. Vui lòng thử lại."],
  ] as const)("alerts on %s", async (status, text) => {
    setup({ status });
    await press();

    expect(screen.getByRole("alert")).toHaveTextContent(text);
  });
});
