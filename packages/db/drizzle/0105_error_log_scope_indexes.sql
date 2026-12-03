CREATE INDEX "error_log_project_idx" ON "error_log" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "error_log_organization_idx" ON "error_log" USING btree ("organization_id");