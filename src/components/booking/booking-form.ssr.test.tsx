// The server render that answers a post made without JavaScript: the component
// starts fresh and `useActionState` already holds the result of that post.
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { BookingFormState } from "@/lib/booking";
import { BookingForm } from "./booking-form";

const posted = vi.hoisted(() => ({ state: undefined as unknown }));

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useActionState: () => [posted.state, () => {}, false],
}));

/** The page issues a new `initialToken` for every such render. */
function tokenInHtml(state: BookingFormState): string | undefined {
  posted.state = state;
  const html = renderToString(
    <BookingForm action={vi.fn()} initialToken="3000.page-signature" />,
  );
  return /name="formToken" value="([^"]*)"/.exec(html)?.[1];
}

describe("BookingForm rendered on the server after a post", () => {
  it("holds the replacement token of a retry result", () => {
    expect(
      tokenInHtml({
        status: "retry",
        reason: "expired",
        formToken: "2000.retry-signature",
        values: {},
      }),
    ).toBe("2000.retry-signature");
  });

  it.each<BookingFormState>([
    { status: "invalid", fieldErrors: {}, values: {} },
    { status: "rate_limited", values: {} },
    { status: "server_error", values: {} },
  ])("holds the new page token after $status", (state) => {
    expect(tokenInHtml(state)).toBe("3000.page-signature");
  });
});
