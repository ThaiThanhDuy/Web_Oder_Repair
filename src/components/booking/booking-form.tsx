"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import type { submitBooking } from "@/app/(site)/dat-lich/actions";
import {
  AlertIcon,
  BoltIcon,
  CheckIcon,
  DropletIcon,
  WrenchIcon,
} from "../icons";
import { CallButton, ZaloButton } from "../ui";
import {
  ChoiceGroup,
  ConsentField,
  TextAreaField,
  TextField,
  type Choice,
} from "./booking-fields";
import { siteConfig } from "@/config/site";
import {
  BOOKING_INITIAL_STATE,
  BOOKING_LIMITS,
  CATEGORY_LABELS,
  URGENCIES,
  URGENCY_LABELS,
  type BookingField,
  type BookingFormState,
} from "@/lib/booking";

// Same order as on screen, so the error summary reads top to bottom.
const FIELD_ORDER: readonly BookingField[] = [
  "customerName",
  "phone",
  "address",
  "serviceCategory",
  "urgency",
  "preferredTime",
  "description",
  "consent",
];

const CATEGORY_CHOICES: readonly Choice[] = [
  {
    value: "electrical",
    label: CATEGORY_LABELS.electrical,
    Icon: BoltIcon,
    iconClassName: "text-elec-ink",
  },
  {
    value: "plumbing",
    label: CATEGORY_LABELS.plumbing,
    Icon: DropletIcon,
    iconClassName: "text-water-ink",
  },
  {
    value: "other",
    label: CATEGORY_LABELS.other,
    Icon: WrenchIcon,
    iconClassName: "text-muted",
  },
];

const URGENCY_CHOICES: readonly Choice[] = URGENCIES.map((value) => ({
  value,
  label: URGENCY_LABELS[value],
}));

type AlertState = Exclude<
  BookingFormState,
  { status: "idle" } | { status: "invalid" }
>;

function alertMessage(state: AlertState): string {
  switch (state.status) {
    case "retry":
      return state.reason === "too_fast"
        ? "Bạn gửi hơi nhanh. Vui lòng bấm Gửi lại."
        : "Phiên biểu mẫu đã hết hạn. Vui lòng bấm Gửi lại.";
    case "rate_limited":
      return `Bạn đã gửi nhiều yêu cầu. Để được hỗ trợ ngay, vui lòng gọi ${siteConfig.phoneDisplay}.`;
    case "server_error":
      return `Hệ thống đang bận. Vui lòng gọi ${siteConfig.phoneDisplay} để được hỗ trợ ngay.`;
  }
}

function ErrorSummary({
  fieldErrors,
}: {
  fieldErrors: Partial<Record<BookingField, string>>;
}) {
  return (
    <div
      role="alert"
      className="rounded-xl border-2 border-danger bg-red-50 p-4"
    >
      <p className="flex items-center gap-2 font-bold text-danger">
        <AlertIcon className="size-5 shrink-0" />
        <span className="text-balance">Vui lòng kiểm tra lại thông tin</span>
      </p>
      <ul className="mt-1">
        {FIELD_ORDER.filter((field) => fieldErrors[field]).map((field) => (
          <li key={field}>
            {/* A plain hash link: works before and without JavaScript. */}
            <a
              href={`#field-${field}`}
              className="flex min-h-11 items-center text-danger underline underline-offset-2"
            >
              {fieldErrors[field]}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** What went wrong with the last submission, if anything. */
export function BookingAlerts({ state }: { state: BookingFormState }) {
  if (state.status === "idle") return null;
  if (state.status === "invalid") {
    return <ErrorSummary fieldErrors={state.fieldErrors} />;
  }

  // Hotline rule: every one of these states offers Call and Zalo.
  return (
    <div
      role="alert"
      className="rounded-xl border-2 border-sample-ink/40 bg-sample-bg p-4"
    >
      <p className="flex items-start gap-2 font-bold text-sample-ink">
        <AlertIcon className="mt-0.5 size-5 shrink-0" />
        {alertMessage(state)}
      </p>
      <p className="mt-1 text-sm">Thông tin bạn đã nhập vẫn được giữ lại.</p>
      <div className="mt-3 flex flex-col gap-3 sm:flex-row">
        <CallButton />
        <ZaloButton />
      </div>
    </div>
  );
}

function SubmitButton({
  pending,
  retry,
}: {
  pending: boolean;
  retry: boolean;
}) {
  const idleLabel = retry ? "Gửi lại" : "Gửi yêu cầu";

  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className="flex min-h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-brand px-8 text-lg font-bold text-white shadow-lg shadow-sky-900/20 transition duration-150 hover:bg-brand-dark active:scale-[.98] disabled:cursor-wait disabled:opacity-80"
    >
      {pending ? (
        <span
          aria-hidden="true"
          className="hidden size-5 shrink-0 rounded-full border-2 border-white/40 border-t-white motion-safe:inline-block motion-safe:animate-spin"
        />
      ) : (
        <CheckIcon className="size-5 shrink-0" />
      )}
      {pending ? "Đang gửi…" : idleLabel}
    </button>
  );
}

export function BookingForm({
  action,
  initialToken,
}: {
  action: typeof submitBooking;
  initialToken: string;
}) {
  const [state, formAction, pending] = useActionState(
    action,
    BOOKING_INITIAL_STATE,
  );
  const alertsRef = useRef<HTMLDivElement>(null);

  // The submit button is far below the alerts: bring them into view.
  useEffect(() => {
    if (state.status !== "idle") alertsRef.current?.focus();
  }, [state]);

  // React resets the form after an action; the reset restores these defaults.
  const values = state.status === "idle" ? {} : state.values;
  const errors = state.status === "invalid" ? state.fieldErrors : {};
  // Later results carry no token and, with JS, `initialToken` is not reissued.
  const [retryToken, setRetryToken] = useState<string | null>(null);
  if (state.status === "retry" && state.formToken !== retryToken) {
    setRetryToken(state.formToken); // React re-renders before committing.
  }
  const token = retryToken ?? initialToken;

  return (
    <form action={formAction} aria-labelledby="booking-form-title">
      <input type="hidden" name="formToken" value={token} />
      {/* Honeypot for bots: off-screen and hidden from assistive tech. */}
      <div className="hp-field" aria-hidden="true">
        <label>
          Website (để trống)
          <input
            type="text"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            defaultValue=""
          />
        </label>
      </div>

      {/* autoFocus does the scrolling when the page is posted without JS. */}
      <div
        ref={alertsRef}
        tabIndex={-1}
        autoFocus={state.status !== "idle"}
        className="mb-6 scroll-mt-24 rounded-xl empty:hidden"
      >
        <BookingAlerts state={state} />
      </div>

      <div className="space-y-6">
        <TextField
          name="customerName"
          label="Họ và tên"
          autoComplete="name"
          required
          maxLength={BOOKING_LIMITS.nameMax}
          defaultValue={values.customerName}
          error={errors.customerName}
        />
        <TextField
          name="phone"
          label="Số điện thoại"
          hint="VD: 0912 345 678"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          required
          maxLength={BOOKING_LIMITS.phoneMax}
          defaultValue={values.phone}
          error={errors.phone}
        />
        <TextField
          name="address"
          label="Địa chỉ cần sửa"
          hint="Số nhà, ngõ, đường, phường/xã"
          autoComplete="street-address"
          required
          maxLength={BOOKING_LIMITS.addressMax}
          defaultValue={values.address}
          error={errors.address}
        />
        <ChoiceGroup
          name="serviceCategory"
          legend="Loại dịch vụ"
          choices={CATEGORY_CHOICES}
          selected={values.serviceCategory}
          error={errors.serviceCategory}
          className="grid-cols-3"
        />
        <ChoiceGroup
          name="urgency"
          legend="Mức độ"
          choices={URGENCY_CHOICES}
          selected={values.urgency || "urgent"}
          error={errors.urgency}
          className="sm:grid-cols-2"
        />
        <TextField
          name="preferredTime"
          label="Thời gian mong muốn"
          hint="Nếu hẹn giờ, VD: sáng thứ Bảy"
          maxLength={BOOKING_LIMITS.preferredTimeMax}
          defaultValue={values.preferredTime}
          error={errors.preferredTime}
        />
        <TextAreaField
          name="description"
          label="Mô tả sự cố"
          hint="VD: ổ cắm trong bếp bị chập, có mùi khét"
          maxLength={BOOKING_LIMITS.descriptionMax}
          defaultValue={values.description}
          error={errors.description}
        />
        <ConsentField checked={values.consent} error={errors.consent} />
        <SubmitButton pending={pending} retry={state.status === "retry"} />
      </div>
    </form>
  );
}
