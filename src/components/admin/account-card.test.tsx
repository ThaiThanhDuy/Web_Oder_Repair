// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AccountCard } from "./account-card";

describe("AccountCard", () => {
  it("shows no extra pills for a plain active account", () => {
    render(
      <ul>
        <AccountCard
          isSelf={false}
          account={{
            id: "a",
            username: "ctv",
            displayName: "Cộng tác",
            role: "collaborator",
            mustChangePassword: false,
            disabled: false,
          }}
        />
      </ul>,
    );

    expect(screen.queryByText("Đã khóa")).toBeNull();
    expect(screen.queryByText("Bạn")).toBeNull();
    expect(screen.queryByText("Chưa đổi mật khẩu")).toBeNull();
  });
});
