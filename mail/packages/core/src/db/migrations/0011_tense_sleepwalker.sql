CREATE TABLE "focus_snapshots" (
	"user_id" text NOT NULL,
	"account_id" text NOT NULL,
	"items" text NOT NULL,
	"analyzed_at" timestamp NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "focus_snapshots" ADD CONSTRAINT "focus_snapshots_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "focus_snapshots_owner_uidx" ON "focus_snapshots" USING btree ("user_id","account_id");