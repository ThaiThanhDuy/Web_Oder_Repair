CREATE TYPE "public"."request_status" AS ENUM('new', 'contacted', 'scheduled', 'in_progress', 'done', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."service_category" AS ENUM('electrical', 'plumbing', 'other');--> statement-breakpoint
CREATE TYPE "public"."urgency" AS ENUM('urgent', 'scheduled');--> statement-breakpoint
CREATE TABLE "repair_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"customer_name" varchar(80) NOT NULL,
	"phone" varchar(16) NOT NULL,
	"address" varchar(200) NOT NULL,
	"service_category" "service_category" NOT NULL,
	"urgency" "urgency" NOT NULL,
	"preferred_time" varchar(100),
	"description" varchar(1000),
	"status" "request_status" DEFAULT 'new' NOT NULL,
	"admin_note" text,
	"consent_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "request_status_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"from_status" "request_status",
	"to_status" "request_status" NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "request_status_events" ADD CONSTRAINT "request_status_events_request_id_repair_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."repair_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "repair_requests_created_at_idx" ON "repair_requests" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "repair_requests_status_idx" ON "repair_requests" USING btree ("status");--> statement-breakpoint
CREATE INDEX "request_status_events_request_id_idx" ON "request_status_events" USING btree ("request_id");