// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AssignFormState } from "@/lib/admin";
import { AssignForm, type Assignee } from "./assign-form";

const ID = "3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c";
const OLD = "2026-11-30T07:05:00.000001Z";
const AN = {
  id: "a1111111-1111-4111-8111-111111111111",
  displayName: "Thợ An",
};
const BINH = {
  id: "b2222222-2222-4222-8222-222222222222",
  displayName: "Thợ Bình",
};

type Action = Parameters<typeof AssignForm>[0]["action"];

function setup(
  result: AssignFormState,
  current: Assignee | null = null,
  technicians = [AN, BINH],
) {
  const action = vi.fn<Action>().mockResolvedValue(result);
  const view = render(
    <AssignForm
      action={action}
      id={ID}
      version={OLD}
      current={current}
      technicians={technicians}
    />,
  );
  return { action, ...view };
}

const button = () => screen.getByRole("button");
const select = () => screen.getByRole("combobox", { name: "Giao cho thợ" });
const hidden = (container: HTMLElement, name: string) =>
  container.querySelector(`input[type="hidden"][name="${name}"]`);

async function save() {
  await act(async () => button().click());
}

describe("AssignForm", () => {
  it("lists unassigned and the active technicians", () => {
    const { container } = setup({ status: "idle" });

    const options = Array.from(select().querySelectorAll("option")).map((o) => [
      o.value,
      o.textContent,
    ]);
    expect(options).toEqual([
      ["", "Chưa giao"],
      [AN.id, "Thợ An"],
      [BINH.id, "Thợ Bình"],
    ]);
    expect(select()).toHaveValue("");
    expect(select()).toHaveAttribute("name", "assignee");
    expect(select().className).toContain("min-h-12");
    expect(select().className).toContain("text-base");
    expect(hidden(container, "id")).toHaveValue(ID);
    expect(hidden(container, "version")).toHaveValue(OLD);
    expect(button()).toHaveTextContent("Lưu giao việc");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("preselects the current assignee", () => {
    setup({ status: "idle" }, { ...BINH, disabled: false });

    expect(select()).toHaveValue(BINH.id);
  });

  it("keeps a locked assignee selectable and marked", () => {
    setup(
      { status: "idle" },
      { id: "c", displayName: "Thợ Cũ", disabled: true },
    );

    expect(select()).toHaveValue("c");
    expect(
      screen.getByRole("option", { name: "Thợ Cũ (đã khóa)" }),
    ).toBeInTheDocument();
  });

  it("posts the fields the server reads", async () => {
    const { action } = setup({ status: "idle" });
    (select() as HTMLSelectElement).value = BINH.id;

    await save();

    const sent = action.mock.calls[0]?.[1];
    expect(Object.fromEntries(sent ?? [])).toEqual({
      id: ID,
      version: OLD,
      assignee: BINH.id,
    });
  });

  it("is disabled while saving", async () => {
    let finish: (state: AssignFormState) => void = () => {};
    const action: Action = () =>
      new Promise((resolve) => {
        finish = resolve;
      });
    render(
      <AssignForm
        action={action}
        id={ID}
        version={OLD}
        current={null}
        technicians={[AN]}
      />,
    );

    await save();
    expect(button()).toBeDisabled();
    expect(button()).toHaveTextContent("Đang lưu…");

    await act(async () => finish({ status: "saved" }));
    expect(button()).toBeEnabled();
  });

  it.each([
    ["saved", "status", "Đã lưu giao việc."],
    ["unchanged", "status", "Không có gì thay đổi."],
    ["not_found", "alert", "Yêu cầu không còn tồn tại."],
  ] as const)("shows %s", async (status, role, text) => {
    setup({ status });

    await save();

    expect(screen.getByRole(role)).toHaveTextContent(text);
  });

  it.each([
    [
      "conflict",
      "Yêu cầu vừa được cập nhật ở nơi khác. Thông tin mới nhất đã được tải lại; kiểm tra rồi lưu lần nữa.",
    ],
    ["invalid", "Thợ này không còn nhận việc được. Vui lòng chọn lại."],
    ["server_error", "Không lưu được do lỗi máy chủ. Vui lòng thử lại."],
  ] as const)("shows %s and keeps the choice", async (status, text) => {
    setup({ status, assignee: BINH.id }, { ...AN, disabled: false });

    await save();

    expect(screen.getByRole("alert")).toHaveTextContent(text);
    expect(select()).toHaveValue(BINH.id);
  });
});
