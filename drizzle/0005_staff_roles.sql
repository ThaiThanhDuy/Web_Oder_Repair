CREATE TYPE "public"."staff_role" AS ENUM('admin', 'collaborator', 'technician');--> statement-breakpoint
CREATE TABLE "request_assignment_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"from_account_id" uuid,
	"to_account_id" uuid,
	"actor_id" uuid,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "staff_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"username" varchar(32) NOT NULL,
	"display_name" varchar(60) NOT NULL,
	"role" "staff_role" NOT NULL,
	"password_hash" varchar(160) NOT NULL,
	"must_change_password" boolean DEFAULT true NOT NULL,
	"disabled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_accounts_username_unique" UNIQUE("username"),
	CONSTRAINT "staff_accounts_username_check" CHECK ("staff_accounts"."username" ~ '^[a-z0-9._-]{3,32}$')
);
--> statement-breakpoint
ALTER TABLE "admin_sessions" ADD COLUMN "account_id" uuid;--> statement-breakpoint
ALTER TABLE "repair_requests" ADD COLUMN "assigned_to" uuid;--> statement-breakpoint
ALTER TABLE "request_status_events" ADD COLUMN "actor_id" uuid;--> statement-breakpoint
ALTER TABLE "request_assignment_events" ADD CONSTRAINT "request_assignment_events_request_id_repair_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."repair_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_assignment_events" ADD CONSTRAINT "request_assignment_events_from_account_id_staff_accounts_id_fk" FOREIGN KEY ("from_account_id") REFERENCES "public"."staff_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_assignment_events" ADD CONSTRAINT "request_assignment_events_to_account_id_staff_accounts_id_fk" FOREIGN KEY ("to_account_id") REFERENCES "public"."staff_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_assignment_events" ADD CONSTRAINT "request_assignment_events_actor_id_staff_accounts_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."staff_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "request_assignment_events_request_id_idx" ON "request_assignment_events" USING btree ("request_id");--> statement-breakpoint
ALTER TABLE "admin_sessions" ADD CONSTRAINT "admin_sessions_account_id_staff_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."staff_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repair_requests" ADD CONSTRAINT "repair_requests_assigned_to_staff_accounts_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."staff_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_status_events" ADD CONSTRAINT "request_status_events_actor_id_staff_accounts_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."staff_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_sessions_account_id_idx" ON "admin_sessions" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "repair_requests_assigned_to_idx" ON "repair_requests" USING btree ("assigned_to");