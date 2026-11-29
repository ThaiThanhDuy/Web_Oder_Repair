// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { siteConfig } from "@/config/site";
import Home from "./page";

describe("Home page", () => {
  it("renders the site name as the main heading", () => {
    render(<Home />);

    expect(
      screen.getByRole("heading", { level: 1, name: siteConfig.name }),
    ).toBeInTheDocument();
  });

  it("renders the site description", () => {
    render(<Home />);

    expect(screen.getByText(siteConfig.description)).toBeInTheDocument();
  });
});
