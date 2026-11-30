// Booking types and constants shared by client and server. Keep it isomorphic:
// no Zod and no server-only imports. drizzle-kit also loads this file.

export const SERVICE_CATEGORIES = ["electrical", "plumbing", "other"] as const;
export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];

export const URGENCIES = ["urgent", "scheduled"] as const;
export type Urgency = (typeof URGENCIES)[number];

export const REQUEST_STATUSES = [
  "new",
  "contacted",
  "scheduled",
  "in_progress",
  "done",
  "cancelled",
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const CATEGORY_LABELS: Record<ServiceCategory, string> = {
  electrical: "Điện",
  plumbing: "Nước",
  other: "Khác",
};

export const URGENCY_LABELS: Record<Urgency, string> = {
  urgent: "Gấp — càng sớm càng tốt",
  scheduled: "Hẹn giờ",
};

export const BOOKING_LIMITS = {
  nameMax: 80,
  phoneMax: 20,
  addressMax: 200,
  preferredTimeMax: 100,
  descriptionMax: 1000,
} as const;

export type BookingField =
  | "customerName"
  | "phone"
  | "address"
  | "serviceCategory"
  | "urgency"
  | "preferredTime"
  | "description"
  | "consent";

export type BookingValues = {
  customerName?: string;
  phone?: string;
  address?: string;
  serviceCategory?: string;
  urgency?: string;
  preferredTime?: string;
  description?: string;
  consent?: boolean;
};

export type BookingFormState =
  | { status: "idle" }
  | {
      status: "invalid";
      fieldErrors: Partial<Record<BookingField, string>>;
      values: BookingValues;
    }
  | {
      status: "retry";
      reason: "too_fast" | "expired";
      formToken: string;
      values: BookingValues;
    }
  | { status: "rate_limited"; values: BookingValues }
  | { status: "server_error"; values: BookingValues };

export const BOOKING_INITIAL_STATE: BookingFormState = { status: "idle" };
