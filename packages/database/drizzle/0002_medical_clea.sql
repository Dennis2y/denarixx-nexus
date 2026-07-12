CREATE TYPE "public"."risk_evidence_kind" AS ENUM('event', 'timeline', 'correlation', 'sensorValue', 'previousIncident');--> statement-breakpoint
CREATE TYPE "public"."risk_feedback_type" AS ENUM('confirmed', 'false_positive', 'needs_review');--> statement-breakpoint
CREATE TYPE "public"."risk_level" AS ENUM('NONE', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL');--> statement-breakpoint
CREATE TYPE "public"."risk_status" AS ENUM('active', 'monitoring', 'resolved', 'dismissed');--> statement-breakpoint
CREATE TABLE "risk_annotations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"risk_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"author_api_key_id" uuid NOT NULL,
	"note" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "risk_assessments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"system_id" text NOT NULL,
	"entity_id" text,
	"risk_type" text NOT NULL,
	"category" text NOT NULL,
	"risk_level" "risk_level" NOT NULL,
	"risk_score" integer NOT NULL,
	"confidence" real NOT NULL,
	"status" "risk_status" DEFAULT 'active' NOT NULL,
	"summary" text NOT NULL,
	"recommendation" text NOT NULL,
	"contributing_event_ids" uuid[] DEFAULT ARRAY[]::uuid[] NOT NULL,
	"correlation_group_id" uuid,
	"reasoning_trace" jsonb NOT NULL,
	"affected_assets" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"affected_systems" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"affected_entities" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"next_evaluation_time" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "risk_evidence" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"risk_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"kind" "risk_evidence_kind" NOT NULL,
	"ref_id" text NOT NULL,
	"description" text NOT NULL,
	"value" jsonb,
	"weight" real NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "risk_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"risk_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"api_key_id" uuid NOT NULL,
	"feedback" "risk_feedback_type" NOT NULL,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "risk_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"risk_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"previous_score" integer,
	"new_score" integer NOT NULL,
	"previous_level" "risk_level",
	"new_level" "risk_level" NOT NULL,
	"previous_status" "risk_status",
	"new_status" "risk_status" NOT NULL,
	"change_reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "risk_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"category" text NOT NULL,
	"risk_type" text NOT NULL,
	"base_risk_level" "risk_level" NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"window_minutes" integer DEFAULT 10 NOT NULL,
	"conditions" jsonb NOT NULL,
	"weight_overrides" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "risk_evaluated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "systems" ADD COLUMN "criticality" text DEFAULT 'standard' NOT NULL;--> statement-breakpoint
ALTER TABLE "risk_annotations" ADD CONSTRAINT "risk_annotations_risk_id_risk_assessments_id_fk" FOREIGN KEY ("risk_id") REFERENCES "public"."risk_assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_annotations" ADD CONSTRAINT "risk_annotations_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_annotations" ADD CONSTRAINT "risk_annotations_author_api_key_id_api_keys_id_fk" FOREIGN KEY ("author_api_key_id") REFERENCES "public"."api_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_assessments" ADD CONSTRAINT "risk_assessments_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_assessments" ADD CONSTRAINT "risk_assessments_correlation_group_id_correlation_groups_id_fk" FOREIGN KEY ("correlation_group_id") REFERENCES "public"."correlation_groups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_evidence" ADD CONSTRAINT "risk_evidence_risk_id_risk_assessments_id_fk" FOREIGN KEY ("risk_id") REFERENCES "public"."risk_assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_evidence" ADD CONSTRAINT "risk_evidence_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_feedback" ADD CONSTRAINT "risk_feedback_risk_id_risk_assessments_id_fk" FOREIGN KEY ("risk_id") REFERENCES "public"."risk_assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_feedback" ADD CONSTRAINT "risk_feedback_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_feedback" ADD CONSTRAINT "risk_feedback_api_key_id_api_keys_id_fk" FOREIGN KEY ("api_key_id") REFERENCES "public"."api_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_history" ADD CONSTRAINT "risk_history_risk_id_risk_assessments_id_fk" FOREIGN KEY ("risk_id") REFERENCES "public"."risk_assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_history" ADD CONSTRAINT "risk_history_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_rules" ADD CONSTRAINT "risk_rules_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "risk_annotations_risk_id_idx" ON "risk_annotations" USING btree ("risk_id");--> statement-breakpoint
CREATE INDEX "risk_annotations_tenant_id_idx" ON "risk_annotations" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "risk_assessments_tenant_id_idx" ON "risk_assessments" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "risk_assessments_system_id_idx" ON "risk_assessments" USING btree ("system_id");--> statement-breakpoint
CREATE INDEX "risk_assessments_entity_id_idx" ON "risk_assessments" USING btree ("entity_id");--> statement-breakpoint
CREATE INDEX "risk_assessments_risk_type_idx" ON "risk_assessments" USING btree ("risk_type");--> statement-breakpoint
CREATE INDEX "risk_assessments_risk_level_idx" ON "risk_assessments" USING btree ("risk_level");--> statement-breakpoint
CREATE INDEX "risk_assessments_status_idx" ON "risk_assessments" USING btree ("status");--> statement-breakpoint
CREATE INDEX "risk_assessments_created_at_idx" ON "risk_assessments" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "risk_assessments_correlation_group_id_idx" ON "risk_assessments" USING btree ("correlation_group_id");--> statement-breakpoint
CREATE INDEX "risk_assessments_next_evaluation_time_idx" ON "risk_assessments" USING btree ("next_evaluation_time");--> statement-breakpoint
CREATE INDEX "risk_evidence_risk_id_idx" ON "risk_evidence" USING btree ("risk_id");--> statement-breakpoint
CREATE INDEX "risk_evidence_tenant_id_idx" ON "risk_evidence" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "risk_feedback_risk_id_idx" ON "risk_feedback" USING btree ("risk_id");--> statement-breakpoint
CREATE INDEX "risk_feedback_tenant_id_idx" ON "risk_feedback" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "risk_history_risk_id_idx" ON "risk_history" USING btree ("risk_id");--> statement-breakpoint
CREATE INDEX "risk_history_tenant_id_idx" ON "risk_history" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "risk_history_created_at_idx" ON "risk_history" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "risk_rules_tenant_id_idx" ON "risk_rules" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "risk_rules_risk_type_idx" ON "risk_rules" USING btree ("risk_type");--> statement-breakpoint
CREATE INDEX "risk_rules_enabled_idx" ON "risk_rules" USING btree ("enabled");--> statement-breakpoint
CREATE INDEX "events_risk_evaluated_at_idx" ON "events" USING btree ("risk_evaluated_at");