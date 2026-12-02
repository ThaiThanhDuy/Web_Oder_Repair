// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TempPasswordNotice } from "./temp-password-notice";

describe("TempPasswordNotice", () => {
  it("can leave out the add link", () => {
    render(
      <TempPasswordNotice
        title="Đã đặt lại mật khẩu."
        password="aaaa-bbbb-cccc-dddd"
        showAddLink={false}
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent(
      "Đã đặt lại mật khẩu.",
    );
    expect(
      screen.getByRole("link", { name: "Về danh sách tài khoản" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("link", { name: "Thêm tài khoản khác" }),
    ).toBeNull();
  });
});
