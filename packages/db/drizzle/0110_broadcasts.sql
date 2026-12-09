CREATE TABLE "broadcast" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"created_by_id" text,
	"name" text NOT NULL,
	"channel_ids" json NOT NULL,
	"audience" json NOT NULL,
	"content" json NOT NULL,
	"template" json,
	"schedule" json,
	"time_zone" text DEFAULT 'UTC' NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"status" text NOT NULL,
	"next_run_at" timestamp,
	"last_due_at" timestamp,
	"rotation_last" json,
	"failed_runs" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "broadcast_recipient" (
	"id" text PRIMARY KEY NOT NULL,
	"run_id" text NOT NULL,
	"participant_id" text,
	"channel_id" text NOT NULL,
	"route" text NOT NULL,
	"skip_reason" text,
	"status" text,
	"external_message_id" text,
	"error" text,
	"market" text,
	"estimated_usd" double precision,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "broadcast_run" (
	"id" text PRIMARY KEY NOT NULL,
	"broadcast_id" text NOT NULL,
	"due_at" timestamp NOT NULL,
	"started_at" timestamp,
	"finished_at" timestamp,
	"status" text NOT NULL,
	"error" text,
	"sent" json,
	"estimate" json,
	"counts" json,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "broadcast" ADD CONSTRAINT "broadcast_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcast" ADD CONSTRAINT "broadcast_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcast_recipient" ADD CONSTRAINT "broadcast_recipient_run_id_broadcast_run_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."broadcast_run"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcast_recipient" ADD CONSTRAINT "broadcast_recipient_participant_id_channel_participant_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."channel_participant"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcast_run" ADD CONSTRAINT "broadcast_run_broadcast_id_broadcast_id_fk" FOREIGN KEY ("broadcast_id") REFERENCES "public"."broadcast"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "broadcast_project_idx" ON "broadcast" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "broadcast_due_idx" ON "broadcast" USING btree ("enabled","next_run_at");--> statement-breakpoint
CREATE INDEX "broadcast_recipient_run_idx" ON "broadcast_recipient" USING btree ("run_id","status");--> statement-breakpoint
CREATE INDEX "broadcast_recipient_external_idx" ON "broadcast_recipient" USING btree ("external_message_id");--> statement-breakpoint
CREATE INDEX "broadcast_run_broadcast_idx" ON "broadcast_run" USING btree ("broadcast_id");