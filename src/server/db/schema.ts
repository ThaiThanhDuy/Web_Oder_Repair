// Drizzle schema. Run `npm run db:generate` after changes and commit `drizzle/`.
// No "server-only" import here: drizzle-kit loads this file outside Next.js.
import {
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
// Relative path: drizzle-kit does not resolve "@/".
import {
  REQUEST_STATUSES,
  SERVICE_CATEGORIES,
  URGENCIES,
} from "../../lib/booking";

export const serviceCategoryEnum = pgEnum(
  "service_category",
  SERVICE_CATEGORIES,
);
export const urgencyEnum = pgEnum("urgency", URGENCIES);
export const requestStatusEnum = pgEnum("request_status", REQUEST_STATUSES);

export const repairRequests = pgTable(
  "repair_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    // Maintained by the DB trigger repair_requests_touch_updated_at (DB clock).
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    customerName: varchar("customer_name", { length: 80 }).notNull(),
    phone: varchar("phone", { length: 16 }).notNull(), // E.164 +84…
    address: varchar("address", { length: 200 }).notNull(),
    serviceCategory: serviceCategoryEnum("service_category").notNull(),
    urgency: urgencyEnum("urgency").notNull(),
    preferredTime: varchar("preferred_time", { length: 100 }),
    description: varchar("description", { length: 1000 }),
    status: requestStatusEnum("status").notNull().default("new"),
    adminNote: text("admin_note"),
    consentAt: timestamp("consent_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    index("repair_requests_created_at_idx").on(t.createdAt),
    index("repair_requests_status_idx").on(t.status),
    index("repair_requests_updated_at_idx").on(t.updatedAt),
  ],
);

export const requestStatusEvents = pgTable(
  "request_status_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => repairRequests.id, { onDelete: "cascade" }),
    fromStatus: requestStatusEnum("from_status"),
    toStatus: requestStatusEnum("to_status").notNull(),
    changedAt: timestamp("changed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("request_status_events_request_id_idx").on(t.requestId)],
);

// Admin logins. Holds no personal data; only the SHA-256 of the cookie token.
export const adminSessions = pgTable("admin_sessions", {
  tokenHash: varchar("token_hash", { length: 64 }).primaryKey(),
  credentialTag: varchar("credential_tag", { length: 32 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});
