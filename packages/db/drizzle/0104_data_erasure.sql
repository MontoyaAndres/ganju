CREATE TABLE "data_erasure" (
	"id" text PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text,
	"requested_by" text NOT NULL,
	"artifact_ids" json NOT NULL,
	"channel_ids" json NOT NULL,
	"discord_channel_ids" json NOT NULL,
	"builder_conversation_ids" json NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"run_after" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"completed_at" timestamp
);
--> statement-breakpoint
CREATE INDEX "data_erasure_due_idx" ON "data_erasure" USING btree ("status","run_after");--> statement-breakpoint
CREATE INDEX "data_erasure_organization_idx" ON "data_erasure" USING btree ("organization_id");