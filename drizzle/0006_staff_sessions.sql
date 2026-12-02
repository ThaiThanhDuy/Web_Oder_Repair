DELETE FROM "admin_sessions";--> statement-breakpoint
ALTER TABLE "admin_sessions" ALTER COLUMN "account_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "admin_sessions" DROP COLUMN "credential_tag";
