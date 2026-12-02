ALTER TABLE "channel_conversation" ADD COLUMN "assigned_user_id" text;--> statement-breakpoint
ALTER TABLE "channel_conversation" ADD COLUMN "assigned_at" timestamp;--> statement-breakpoint
ALTER TABLE "channel_conversation" ADD CONSTRAINT "channel_conversation_assigned_user_id_user_id_fk" FOREIGN KEY ("assigned_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;