ALTER TABLE "ai_settings" ADD COLUMN "focus_request_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_settings" ADD COLUMN "focus_window_started_at" timestamp;