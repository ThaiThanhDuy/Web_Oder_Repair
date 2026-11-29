import "server-only";
import { z } from "zod";
import {
  BOOKING_LIMITS,
  SERVICE_CATEGORIES,
  URGENCIES,
  type BookingValues,
} from "@/lib/booking";
import { normalizeVnPhone } from "@/lib/phone";

const NAME_ERROR = "Vui lòng nhập họ tên (2–80 ký tự)";
const PHONE_ERROR = "Số điện thoại chưa đúng (VD: 0912 345 678)";
const ADDRESS_ERROR = "Vui lòng nhập địa chỉ (5–200 ký tự)";
const CATEGORY_ERROR = "Vui lòng chọn loại dịch vụ";
const URGENCY_ERROR = "Vui lòng chọn mức độ";
const TOO_LONG_ERROR = "Nội dung quá dài";
const CONSENT_ERROR = "Vui lòng đồng ý để chúng tôi liên hệ";

function requiredText(min: number, max: number, error: string) {
  return z.string({ error }).trim().min(min, error).max(max, error);
}

/** Trimmed text that may be left out; blank becomes null. */
function optionalText(max: number) {
  return (
    z
      .string({ error: TOO_LONG_ERROR })
      // Textareas submit CRLF, but `maxLength` counts a line break as one.
      .overwrite((value) => value.replace(/\r\n/g, "\n"))
      .trim()
      .max(max, TOO_LONG_ERROR)
      .optional()
      .transform((value) => value || null)
  );
}

const phone = z
  .string({ error: PHONE_ERROR })
  .trim()
  .max(BOOKING_LIMITS.phoneMax, PHONE_ERROR)
  .transform((value, ctx) => {
    const normalized = normalizeVnPhone(value);
    if (normalized === null) {
      ctx.addIssue({ code: "custom", message: PHONE_ERROR });
      return z.NEVER;
    }
    return normalized;
  });

export const bookingInputSchema = z.object({
  customerName: requiredText(2, BOOKING_LIMITS.nameMax, NAME_ERROR),
  phone,
  address: requiredText(5, BOOKING_LIMITS.addressMax, ADDRESS_ERROR),
  serviceCategory: z.enum(SERVICE_CATEGORIES, { error: CATEGORY_ERROR }),
  urgency: z.enum(URGENCIES, { error: URGENCY_ERROR }),
  preferredTime: optionalText(BOOKING_LIMITS.preferredTimeMax),
  description: optionalText(BOOKING_LIMITS.descriptionMax),
  consent: z.literal(true, { error: CONSENT_ERROR }),
});

export type BookingInput = z.output<typeof bookingInputSchema>;

/** Splits a submitted form into unvalidated values and anti-spam fields. */
export function readBookingForm(fd: FormData): {
  raw: BookingValues;
  formToken: string | null;
  honeypot: string;
} {
  function text(name: string): string {
    const value = fd.get(name);
    return typeof value === "string" ? value : "";
  }

  return {
    raw: {
      customerName: text("customerName"),
      phone: text("phone"),
      address: text("address"),
      serviceCategory: text("serviceCategory"),
      urgency: text("urgency"),
      preferredTime: text("preferredTime"),
      description: text("description"),
      consent: text("consent") === "on",
    },
    formToken: fd.has("formToken") ? text("formToken") : null,
    honeypot: text("website"),
  };
}
