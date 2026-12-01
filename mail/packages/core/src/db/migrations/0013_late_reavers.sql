CREATE TABLE "prepared_replies" (
	"user_id" text NOT NULL,
	"account_id" text NOT NULL,
	"thread_id" text NOT NULL,
	"fingerprint" text NOT NULL,
	"sender_email" text NOT NULL,
	"suggestion" text NOT NULL,
	"status" text DEFAULT 'ready' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"expires_at" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_settings" ADD COLUMN "prepare_replies_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "prepared_replies" ADD CONSTRAINT "prepared_replies_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "prepared_replies_thread_uidx" ON "prepared_replies" USING btree ("user_id","account_id","thread_id");--> statement-breakpoint
CREATE INDEX "prepared_replies_expires_idx" ON "prepared_replies" USING btree ("expires_at");