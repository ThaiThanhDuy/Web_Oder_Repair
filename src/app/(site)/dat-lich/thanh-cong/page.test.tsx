// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import SuccessPage, { metadata } from "./page";

describe("booking success page", () => {
  it("confirms the request and keeps the hotline and home link", () => {
    const { container } = render(<SuccessPage />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Đã nhận yêu cầu của bạn",
    );
    expect(
      screen.getByText("Chúng tôi sẽ gọi lại để xác nhận."),
    ).toBeInTheDocument();
    expect(
      container.querySelector('a[href="tel:+84900000000"]'),
    ).toBeInTheDocument();
    expect(
      container.querySelector('a[href="https://zalo.me/0900000000"]'),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Về trang chủ" })).toHaveAttribute(
      "href",
      "/",
    );
  });

  it("is not indexed and has its own canonical", () => {
    expect(metadata.robots).toEqual({ index: false });
    expect(metadata.alternates?.canonical).toBe("/dat-lich/thanh-cong");
  });
});
