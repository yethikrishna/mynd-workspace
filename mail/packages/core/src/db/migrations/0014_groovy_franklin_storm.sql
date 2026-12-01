CREATE TABLE "reply_outcomes" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"account_id" text NOT NULL,
	"thread_id" text NOT NULL,
	"sender_email" text NOT NULL,
	"outcome" text NOT NULL,
	"similarity" real,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reply_outcomes" ADD CONSTRAINT "reply_outcomes_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reply_outcomes_user_sender_idx" ON "reply_outcomes" USING btree ("user_id","sender_email","created_at");--> statement-breakpoint
CREATE INDEX "reply_outcomes_created_idx" ON "reply_outcomes" USING btree ("created_at");