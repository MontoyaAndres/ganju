CREATE TABLE "channel_comment" (
	"id" text PRIMARY KEY NOT NULL,
	"channel_id" text NOT NULL,
	"external_comment_id" text NOT NULL,
	"external_media_id" text,
	"external_user_id" text NOT NULL,
	"status" text NOT NULL,
	"error_message" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "channel_comment" ADD CONSTRAINT "channel_comment_channel_id_channel_id_fk" FOREIGN KEY ("channel_id") REFERENCES "public"."channel"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "channel_comment_channel_comment_idx" ON "channel_comment" USING btree ("channel_id","external_comment_id");--> statement-breakpoint
CREATE INDEX "channel_comment_channel_created_idx" ON "channel_comment" USING btree ("channel_id","created_at");--> statement-breakpoint
CREATE INDEX "channel_comment_channel_user_idx" ON "channel_comment" USING btree ("channel_id","external_user_id");