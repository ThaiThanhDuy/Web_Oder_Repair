"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { BookingFormState } from "@/lib/booking";
import { insertRepairRequest } from "@/server/booking/repository";
import { readBookingForm } from "@/server/booking/schema";
import {
  bookingLimiters,
  processBookingSubmission,
  type SubmitResult,
} from "@/server/booking/submit";
import { getClientIp } from "@/server/client-ip";
import { getServerEnv } from "@/server/env";

export async function submitBooking(
  prev: BookingFormState,
  fd: FormData,
): Promise<BookingFormState> {
  let result: SubmitResult;
  try {
    const env = getServerEnv();
    const clientIp = getClientIp(await headers(), env.TRUSTED_PROXY_HOPS);
    result = await processBookingSubmission(
      fd,
      { nowMs: Date.now(), clientIp },
      {
        insert: insertRepairRequest,
        secret: env.FORM_TOKEN_SECRET,
        limiters: bookingLimiters,
      },
    );
  } catch {
    // Fixed text only: an error here could carry personal data.
    console.error("booking: submit failed");
    return { status: "server_error", values: readBookingForm(fd).raw };
  }

  // Outside the try: redirect() works by throwing.
  if (result.ok) redirect("/dat-lich/thanh-cong");
  return result.state;
}
