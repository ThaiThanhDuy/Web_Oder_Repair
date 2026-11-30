// @vitest-environment jsdom
import { act, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { UpdateFormState } from "@/lib/admin";
import { UpdateForm } from "./update-form";

const ID = "3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c";
const OLD = "2026-11-30T07:05:00.000001Z";
const FRESH = "2026-11-30T08:00:00.000002Z";
const TYPED = { status: "scheduled", note: "Hẹn 9h sáng mai" };

type Action = Parameters<typeof UpdateForm>[0]["action"];

const props = {
  id: ID,
  version: OLD,
  status: "new",
  adminNote: "Ghi chú cũ",
} as const;

function setup(result: UpdateFormState) {
  const action = vi.fn<Action>().mockResolvedValue(result);
  const view = render(<UpdateForm action={action} {...props} />);
  return { action, ...view };
}

const button = () => screen.getByRole("button");
const note = () =>
  screen.getByRole("textbox", { name: "Ghi chú nội bộ (khách không thấy)" });
const radio = (name: string) => screen.getByRole("radio", { name });
const hidden = (container: HTMLElement, name: string) =>
  container.querySelector(`input[type="hidden"][name="${name}"]`);

async function save() {
  await act(async () => button().click());
}

describe("UpdateForm", () => {
  it("shows the stored status and note", () => {
    const { container } = setup({ status: "unchanged" });

    const group = screen.getByRole("group", { name: "Trạng thái" });
    expect(within(group).getAllByRole("radio")).toHaveLength(6);
    expect(radio("Mới")).toBeChecked();
    expect(note()).toHaveValue("Ghi chú cũ");
    expect(note()).toHaveAttribute("maxlength", "2000");
    expect(note()).toHaveAccessibleDescription("Tối đa 2000 ký tự.");
    expect(hidden(container, "id")).toHaveValue(ID);
    expect(hidden(container, "version")).toHaveValue(OLD);
    expect(button()).toHaveTextContent("Lưu thay đổi");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("shows an empty note as an empty field", () => {
    render(<UpdateForm action={vi.fn()} {...props} adminNote={null} />);

    expect(note()).toHaveValue("");
  });

  it("posts the fields the server reads", async () => {
    const { action } = setup({ status: "unchanged" });
    radio("Đã hẹn lịch").click();

    await save();

    const sent = action.mock.calls[0]?.[1];
    expect(Object.fromEntries(sent ?? [])).toEqual({
      id: ID,
      version: OLD,
      status: "scheduled",
      note: "Ghi chú cũ",
    });
  });

  it("is disabled while saving", async () => {
    let finish: (state: UpdateFormState) => void = () => {};
    const action: Action = () =>
      new Promise((resolve) => {
        finish = resolve;
      });
    render(<UpdateForm action={action} {...props} />);

    await save();
    expect(button()).toBeDisabled();
    expect(button()).toHaveTextContent("Đang lưu…");

    await act(async () => finish({ status: "saved" }));
    expect(button()).toBeEnabled();
    expect(button()).toHaveTextContent("Lưu thay đổi");
  });

  it.each([
    [{ status: "saved" }, "status", "Đã lưu thay đổi."],
    [{ status: "unchanged" }, "status", "Không có gì thay đổi."],
    [{ status: "not_found" }, "alert", "Yêu cầu không còn tồn tại."],
    [
      { status: "server_error", values: TYPED },
      "alert",
      "Không lưu được do lỗi máy chủ. Vui lòng thử lại.",
    ],
    [
      {
        status: "invalid",
        fieldErrors: { form: "Dữ liệu gửi lên không hợp lệ." },
        values: TYPED,
      },
      "alert",
      "Dữ liệu gửi lên không hợp lệ.",
    ],
  ] as const)("announces %o as a %s", async (state, role, message) => {
    setup(state);

    await save();

    expect(screen.getByRole(role)).toHaveTextContent(message);
    expect(screen.getByRole(role).parentElement).toHaveFocus();
  });

  it("keeps the typed input over the stored values", async () => {
    setup({ status: "server_error", values: TYPED });

    await save();

    expect(radio("Đã hẹn lịch")).toBeChecked();
    expect(note()).toHaveValue(TYPED.note);
  });

  it("keeps an emptied note instead of restoring the stored one", async () => {
    setup({ status: "server_error", values: { status: "new", note: "" } });

    await save();

    expect(note()).toHaveValue("");
  });

  it("on a conflict keeps the input, takes the fresh version and shows what is stored", async () => {
    const { action, container, rerender } = setup({
      status: "conflict",
      values: TYPED,
    });
    await save();
    // What the revalidated page sends down.
    rerender(
      <UpdateForm
        action={action}
        id={ID}
        version={FRESH}
        status="done"
        adminNote="Đã sửa xong, thu tiền"
      />,
    );

    expect(hidden(container, "version")).toHaveValue(FRESH);
    expect(radio("Đã hẹn lịch")).toBeChecked();
    expect(note()).toHaveValue(TYPED.note);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(
      "Yêu cầu vừa được cập nhật ở nơi khác. Thông tin mới nhất đã được tải lại; kiểm tra rồi bấm Lưu lần nữa.",
    );
    expect(alert).toHaveTextContent("Trạng thái đang lưu: Hoàn thành");
    expect(alert).toHaveTextContent("Đã sửa xong, thu tiền");
  });

  it("shows the fresh stored values after a save", async () => {
    const { action, container, rerender } = setup({ status: "saved" });
    await save();

    rerender(
      <UpdateForm
        action={action}
        id={ID}
        version={FRESH}
        status="done"
        adminNote="Xong"
      />,
    );

    expect(radio("Hoàn thành")).toBeChecked();
    expect(note()).toHaveValue("Xong");
    expect(hidden(container, "version")).toHaveValue(FRESH);
  });

  it("puts a note error under the note", async () => {
    setup({
      status: "invalid",
      fieldErrors: { note: "Ghi chú tối đa 2000 ký tự." },
      values: TYPED,
    });

    await save();

    expect(note()).toHaveAttribute("aria-invalid", "true");
    expect(note()).toHaveAccessibleDescription(
      "Tối đa 2000 ký tự. Ghi chú tối đa 2000 ký tự.",
    );
    expect(note()).toHaveValue(TYPED.note);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
