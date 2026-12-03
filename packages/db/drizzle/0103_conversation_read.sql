CREATE TABLE "channel_conversation_read" (
	"conversation_id" text NOT NULL,
	"user_id" text NOT NULL,
	"read_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "channel_conversation_read_conversation_id_user_id_pk" PRIMARY KEY("conversation_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "channel_conversation_read" ADD CONSTRAINT "channel_conversation_read_conversation_id_channel_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."channel_conversation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "channel_conversation_read" ADD CONSTRAINT "channel_conversation_read_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;