CREATE TABLE "thread_insights" (
	"user_id" text NOT NULL,
	"account_id" text NOT NULL,
	"thread_id" text NOT NULL,
	"fingerprint" text NOT NULL,
	"category" text NOT NULL,
	"confidence" real NOT NULL,
	"reply_probability" real,
	"sender_email" text NOT NULL,
	"analyzed_at" timestamp NOT NULL,
	"last_seen_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_settings" ADD COLUMN "background_usage_day" text;--> statement-breakpoint
ALTER TABLE "ai_settings" ADD COLUMN "background_classify_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_settings" ADD COLUMN "background_draft_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "thread_insights" ADD CONSTRAINT "thread_insights_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "thread_insights_thread_uidx" ON "thread_insights" USING btree ("user_id","account_id","thread_id");--> statement-breakpoint
CREATE INDEX "thread_insights_last_seen_idx" ON "thread_insights" USING btree ("last_seen_at");