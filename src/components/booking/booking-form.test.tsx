// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { submitBooking } from "@/app/(site)/dat-lich/actions";
import type { BookingFormState, BookingValues } from "@/lib/booking";
import { BookingAlerts, BookingForm } from "./booking-form";

const TOKEN = "1000.initial-signature";
const TEL = 'a[href="tel:+84900000000"]';
const ZALO = 'a[href="https://zalo.me/0900000000"]';

const VALUES: BookingValues = {
  customerName: "Test Person",
  phone: "12345",
  address: "1 Test Street",
  serviceCategory: "plumbing",
  urgency: "scheduled",
  preferredTime: "Saturday",
  description: "Leaking tap",
  consent: true,
};

function renderForm(action: typeof submitBooking = vi.fn()) {
  const { container } = render(
    <BookingForm action={action} initialToken={TOKEN} />,
  );
  const form = container.querySelector("form")!;

  function control(selector: string) {
    return container.querySelector<HTMLInputElement>(selector)!;
  }

  return { container, form, control };
}

async function submit(form: HTMLFormElement) {
  await act(async () => {
    fireEvent.submit(form);
  });
}

describe("BookingForm markup", () => {
  it("has every named field, each with its id", () => {
    const { container, control } = renderForm();

    for (const name of [
      "customerName",
      "phone",
      "address",
      "preferredTime",
      "description",
      "consent",
    ]) {
      expect(control(`[name="${name}"]`)).toHaveAttribute(
        "id",
        `field-${name}`,
      );
    }
    for (const name of ["serviceCategory", "urgency"]) {
      expect(
        container.querySelector(`#field-${name} input[name="${name}"]`),
      ).not.toBeNull();
    }
    expect(control('[name="formToken"]')).toBeInTheDocument();
    expect(control('[name="website"]')).toBeInTheDocument();
  });

  it("marks required fields in HTML and in text", () => {
    const { control } = renderForm();

    for (const name of ["customerName", "phone", "address", "consent"]) {
      expect(control(`[name="${name}"]`)).toBeRequired();
    }
    expect(control('[name="preferredTime"]')).not.toBeRequired();
    expect(control('[name="description"]')).not.toBeRequired();
    expect(
      screen.getByRole("textbox", { name: "Họ và tên (bắt buộc)" }),
    ).toBeInTheDocument();
  });

  it("mirrors the limits and preselects urgent only", () => {
    const { container, control } = renderForm();

    expect(control("#field-phone")).toHaveAttribute("type", "tel");
    expect(control("#field-phone")).toHaveAttribute("maxlength", "20");
    expect(control("#field-description")).toHaveAttribute("maxlength", "1000");
    expect(control('[name="urgency"][value="urgent"]')).toBeChecked();
    expect(
      container.querySelector('[name="serviceCategory"]:checked'),
    ).toBeNull();
    expect(control("#field-consent")).not.toBeChecked();
    expect(control("#field-consent")).toHaveAttribute("value", "on");
  });

  it("hides the honeypot from people and assistive tech", () => {
    const { control } = renderForm();
    const honeypot = control('[name="website"]');

    expect(honeypot).toHaveAttribute("tabindex", "-1");
    expect(honeypot).toHaveAttribute("autocomplete", "off");
    expect(honeypot.closest(".hp-field")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  it("sends the initial form token", () => {
    const { control } = renderForm();

    expect(control('[name="formToken"]')).toHaveValue(TOKEN);
  });

  it("links the consent label to the privacy policy", () => {
    renderForm();

    expect(
      screen.getByRole("link", { name: /Chính sách bảo mật/ }),
    ).toHaveAttribute("href", "/chinh-sach-bao-mat");
  });

  it("starts without alerts and never animates the submit button", () => {
    const { container } = renderForm();

    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: "Gửi yêu cầu" })).toBeEnabled();
    expect(
      container.querySelector('.reveal, .page-enter, [class*="anim-"]'),
    ).toBeNull();
  });
});

describe("BookingForm after the action returns", () => {
  it("keeps the input and ties each error to its field", async () => {
    const action = vi.fn<typeof submitBooking>().mockResolvedValue({
      status: "invalid",
      fieldErrors: { phone: "Phone error", serviceCategory: "Category error" },
      values: VALUES,
    });
    const { form, control } = renderForm(action);
    await submit(form);

    expect(action).toHaveBeenCalledTimes(1);
    expect(control("#field-customerName")).toHaveValue("Test Person");
    expect(control("#field-phone")).toHaveValue("12345");
    expect(control("#field-address")).toHaveValue("1 Test Street");
    expect(control("#field-preferredTime")).toHaveValue("Saturday");
    expect(control("#field-description")).toHaveValue("Leaking tap");
    expect(control('[name="serviceCategory"][value="plumbing"]')).toBeChecked();
    expect(control('[name="urgency"][value="scheduled"]')).toBeChecked();
    expect(control("#field-consent")).toBeChecked();

    const phone = control("#field-phone");
    expect(phone).toHaveAttribute("aria-invalid", "true");
    expect(phone).toHaveAttribute(
      "aria-describedby",
      "field-phone-hint field-phone-error",
    );
    expect(phone).toHaveAccessibleDescription("VD: 0912 345 678 Phone error");
    expect(control("#field-serviceCategory")).toHaveAttribute(
      "aria-describedby",
      "field-serviceCategory-error",
    );
    expect(control("#field-address")).not.toHaveAttribute("aria-invalid");
    // The summary is far above the submit button, so focus moves to it.
    expect(screen.getByRole("alert").parentElement).toHaveFocus();
  });

  it("uses the fresh token on retry and offers to send again", async () => {
    const action = vi.fn<typeof submitBooking>().mockResolvedValue({
      status: "retry",
      reason: "too_fast",
      formToken: "2000.fresh-signature",
      values: VALUES,
    });
    const { form, control } = renderForm(action);
    await submit(form);

    expect(control('[name="formToken"]')).toHaveValue("2000.fresh-signature");
    expect(control("#field-customerName")).toHaveValue("Test Person");
    expect(screen.getByRole("button", { name: "Gửi lại" })).toBeEnabled();

    await submit(form);
    const sent = action.mock.calls[1]?.[1];
    expect(sent?.get("formToken")).toBe("2000.fresh-signature");
    expect(sent?.get("consent")).toBe("on");
    expect(sent?.get("urgency")).toBe("scheduled");
  });

  it("keeps edits made between two submissions", async () => {
    const action = vi
      .fn<typeof submitBooking>()
      .mockImplementation(async (_previous, fd) => ({
        status: "server_error",
        values: {
          ...VALUES,
          customerName: String(fd.get("customerName")),
          serviceCategory: String(fd.get("serviceCategory")),
        },
      }));
    const { form, control } = renderForm(action);
    await submit(form);

    fireEvent.change(control("#field-customerName"), {
      target: { value: "Second Name" },
    });
    fireEvent.click(control('[name="serviceCategory"][value="other"]'));
    await submit(form);

    expect(control("#field-customerName")).toHaveValue("Second Name");
    expect(control('[name="serviceCategory"][value="other"]')).toBeChecked();
  });

  it("disables the button while sending", async () => {
    let finish: (state: BookingFormState) => void = () => {};
    const action = vi.fn<typeof submitBooking>().mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { form } = renderForm(action);
    await submit(form);

    const button = screen.getByRole("button", { name: "Đang gửi…" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");

    await act(async () => finish({ status: "server_error", values: VALUES }));
    expect(screen.getByRole("button", { name: "Gửi yêu cầu" })).toBeEnabled();
  });
});

describe("BookingAlerts", () => {
  it("renders nothing before the first submission", () => {
    const { container } = render(<BookingAlerts state={{ status: "idle" }} />);

    expect(container).toBeEmptyDOMElement();
  });

  it("links each invalid field, in form order", () => {
    render(
      <BookingAlerts
        state={{
          status: "invalid",
          fieldErrors: { consent: "Consent error", phone: "Phone error" },
          values: {},
        }}
      />,
    );

    const links = screen.getByRole("alert").querySelectorAll("a");
    expect([...links].map((link) => link.getAttribute("href"))).toEqual([
      "#field-phone",
      "#field-consent",
    ]);
    expect(screen.getByRole("link", { name: "Phone error" })).toHaveAttribute(
      "href",
      "#field-phone",
    );
  });

  it.each<[string, BookingFormState, string]>([
    [
      "rate_limited",
      { status: "rate_limited", values: {} },
      "Bạn đã gửi nhiều yêu cầu. Để được hỗ trợ ngay, vui lòng gọi 0900 000 000.",
    ],
    [
      "server_error",
      { status: "server_error", values: {} },
      "Hệ thống đang bận. Vui lòng gọi 0900 000 000 để được hỗ trợ ngay.",
    ],
    [
      "too_fast",
      { status: "retry", reason: "too_fast", formToken: TOKEN, values: {} },
      "Bạn gửi hơi nhanh. Vui lòng bấm Gửi lại.",
    ],
    [
      "expired",
      { status: "retry", reason: "expired", formToken: TOKEN, values: {} },
      "Phiên biểu mẫu đã hết hạn. Vui lòng bấm Gửi lại.",
    ],
  ])("shows %s with Call and Zalo links", (_name, state, message) => {
    render(<BookingAlerts state={state} />);
    const alert = screen.getByRole("alert");

    expect(alert).toHaveTextContent(message);
    expect(alert.querySelector(TEL)).toHaveAccessibleName("Gọi 0900 000 000");
    expect(alert.querySelector(ZALO)).toBeInTheDocument();
  });
});
