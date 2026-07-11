CREATE TABLE "correlation_group_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"correlation_group_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"matched_on" text[] NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "correlation_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"first_event_at" timestamp with time zone NOT NULL,
	"last_activity_at" timestamp with time zone NOT NULL,
	"event_count" integer DEFAULT 0 NOT NULL,
	"matched_keys" text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "entity_id" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "device_id" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "session_id" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "trace_id" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "request_id" text;--> statement-breakpoint
ALTER TABLE "correlation_group_events" ADD CONSTRAINT "correlation_group_events_correlation_group_id_correlation_groups_id_fk" FOREIGN KEY ("correlation_group_id") REFERENCES "public"."correlation_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "correlation_group_events" ADD CONSTRAINT "correlation_group_events_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "correlation_group_events" ADD CONSTRAINT "correlation_group_events_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "correlation_groups" ADD CONSTRAINT "correlation_groups_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "correlation_group_events_group_id_event_id_key" ON "correlation_group_events" USING btree ("correlation_group_id","event_id");--> statement-breakpoint
CREATE INDEX "correlation_group_events_group_id_idx" ON "correlation_group_events" USING btree ("correlation_group_id");--> statement-breakpoint
CREATE INDEX "correlation_group_events_event_id_idx" ON "correlation_group_events" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "correlation_group_events_tenant_id_idx" ON "correlation_group_events" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "correlation_groups_tenant_id_idx" ON "correlation_groups" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "correlation_groups_last_activity_at_idx" ON "correlation_groups" USING btree ("last_activity_at");--> statement-breakpoint
CREATE INDEX "events_entity_id_idx" ON "events" USING btree ("entity_id");--> statement-breakpoint
CREATE INDEX "events_device_id_idx" ON "events" USING btree ("device_id");--> statement-breakpoint
CREATE INDEX "events_session_id_idx" ON "events" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "events_trace_id_idx" ON "events" USING btree ("trace_id");--> statement-breakpoint
CREATE INDEX "events_request_id_idx" ON "events" USING btree ("request_id");