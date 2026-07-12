CREATE TYPE "public"."decision_approval_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."decision_feedback_type" AS ENUM('effective', 'ineffective', 'partially_effective', 'needs_review');--> statement-breakpoint
CREATE TYPE "public"."decision_policy_effect" AS ENUM('allow', 'block', 'require_approval', 'adjust_priority');--> statement-breakpoint
CREATE TYPE "public"."decision_priority" AS ENUM('LOW', 'MEDIUM', 'HIGH', 'URGENT', 'CRITICAL');--> statement-breakpoint
CREATE TYPE "public"."decision_status" AS ENUM('proposed', 'pending_approval', 'approved', 'rejected', 'executed', 'superseded');--> statement-breakpoint
CREATE TABLE "decision_approvals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"decision_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"api_key_id" uuid,
	"role" text NOT NULL,
	"status" "decision_approval_status" DEFAULT 'pending' NOT NULL,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "decision_assessments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"system_id" text NOT NULL,
	"entity_id" text,
	"risk_assessment_id" uuid NOT NULL,
	"decision_type" text NOT NULL,
	"decision_status" "decision_status" DEFAULT 'proposed' NOT NULL,
	"decision_score" integer NOT NULL,
	"confidence" real NOT NULL,
	"priority" "decision_priority" NOT NULL,
	"recommended_action" jsonb NOT NULL,
	"alternative_actions" jsonb NOT NULL,
	"reasoning_trace" jsonb NOT NULL,
	"supporting_evidence" jsonb NOT NULL,
	"trade_off_analysis" jsonb NOT NULL,
	"estimated_impact" text NOT NULL,
	"estimated_cost" real NOT NULL,
	"estimated_benefit" real NOT NULL,
	"estimated_risk_reduction" real NOT NULL,
	"required_approvals" jsonb NOT NULL,
	"rollback_strategy" text NOT NULL,
	"execution_constraints" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "decision_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"decision_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"api_key_id" uuid NOT NULL,
	"feedback" "decision_feedback_type" NOT NULL,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "decision_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"decision_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"previous_status" "decision_status",
	"new_status" "decision_status" NOT NULL,
	"previous_decision_type" text,
	"new_decision_type" text NOT NULL,
	"previous_score" integer,
	"new_score" integer NOT NULL,
	"change_reason" text NOT NULL,
	"actor" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "decision_options" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"decision_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"decision_type" text NOT NULL,
	"description" text NOT NULL,
	"pros" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"cons" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"estimated_impact" text NOT NULL,
	"estimated_cost" real NOT NULL,
	"estimated_benefit" real NOT NULL,
	"estimated_risk_reduction" real NOT NULL,
	"policy_compliant" boolean NOT NULL,
	"required_approvals" jsonb NOT NULL,
	"rank_score" integer NOT NULL,
	"rank" integer NOT NULL,
	"is_recommended" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "decision_policies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"policy_type" text NOT NULL,
	"conditions" jsonb NOT NULL,
	"effect" "decision_policy_effect" NOT NULL,
	"effect_params" jsonb,
	"enabled" boolean DEFAULT true NOT NULL,
	"priority" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "decision_simulations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"decision_id" uuid,
	"risk_assessment_id" uuid NOT NULL,
	"decision_type" text NOT NULL,
	"expected_outcome" text NOT NULL,
	"estimated_risk_reduction" real NOT NULL,
	"estimated_operational_impact" text NOT NULL,
	"assumptions" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "decision_approvals" ADD CONSTRAINT "decision_approvals_decision_id_decision_assessments_id_fk" FOREIGN KEY ("decision_id") REFERENCES "public"."decision_assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_approvals" ADD CONSTRAINT "decision_approvals_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_approvals" ADD CONSTRAINT "decision_approvals_api_key_id_api_keys_id_fk" FOREIGN KEY ("api_key_id") REFERENCES "public"."api_keys"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_assessments" ADD CONSTRAINT "decision_assessments_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_assessments" ADD CONSTRAINT "decision_assessments_risk_assessment_id_risk_assessments_id_fk" FOREIGN KEY ("risk_assessment_id") REFERENCES "public"."risk_assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_feedback" ADD CONSTRAINT "decision_feedback_decision_id_decision_assessments_id_fk" FOREIGN KEY ("decision_id") REFERENCES "public"."decision_assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_feedback" ADD CONSTRAINT "decision_feedback_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_feedback" ADD CONSTRAINT "decision_feedback_api_key_id_api_keys_id_fk" FOREIGN KEY ("api_key_id") REFERENCES "public"."api_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_history" ADD CONSTRAINT "decision_history_decision_id_decision_assessments_id_fk" FOREIGN KEY ("decision_id") REFERENCES "public"."decision_assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_history" ADD CONSTRAINT "decision_history_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_options" ADD CONSTRAINT "decision_options_decision_id_decision_assessments_id_fk" FOREIGN KEY ("decision_id") REFERENCES "public"."decision_assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_options" ADD CONSTRAINT "decision_options_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_policies" ADD CONSTRAINT "decision_policies_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_simulations" ADD CONSTRAINT "decision_simulations_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_simulations" ADD CONSTRAINT "decision_simulations_decision_id_decision_assessments_id_fk" FOREIGN KEY ("decision_id") REFERENCES "public"."decision_assessments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_simulations" ADD CONSTRAINT "decision_simulations_risk_assessment_id_risk_assessments_id_fk" FOREIGN KEY ("risk_assessment_id") REFERENCES "public"."risk_assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "decision_approvals_decision_id_idx" ON "decision_approvals" USING btree ("decision_id");--> statement-breakpoint
CREATE INDEX "decision_approvals_tenant_id_idx" ON "decision_approvals" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "decision_approvals_status_idx" ON "decision_approvals" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "decision_assessments_tenant_risk_assessment_idx" ON "decision_assessments" USING btree ("tenant_id","risk_assessment_id");--> statement-breakpoint
CREATE INDEX "decision_assessments_tenant_id_idx" ON "decision_assessments" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "decision_assessments_system_id_idx" ON "decision_assessments" USING btree ("system_id");--> statement-breakpoint
CREATE INDEX "decision_assessments_entity_id_idx" ON "decision_assessments" USING btree ("entity_id");--> statement-breakpoint
CREATE INDEX "decision_assessments_decision_type_idx" ON "decision_assessments" USING btree ("decision_type");--> statement-breakpoint
CREATE INDEX "decision_assessments_decision_status_idx" ON "decision_assessments" USING btree ("decision_status");--> statement-breakpoint
CREATE INDEX "decision_assessments_priority_idx" ON "decision_assessments" USING btree ("priority");--> statement-breakpoint
CREATE INDEX "decision_assessments_created_at_idx" ON "decision_assessments" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "decision_assessments_risk_assessment_id_idx" ON "decision_assessments" USING btree ("risk_assessment_id");--> statement-breakpoint
CREATE INDEX "decision_feedback_decision_id_idx" ON "decision_feedback" USING btree ("decision_id");--> statement-breakpoint
CREATE INDEX "decision_feedback_tenant_id_idx" ON "decision_feedback" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "decision_history_decision_id_idx" ON "decision_history" USING btree ("decision_id");--> statement-breakpoint
CREATE INDEX "decision_history_tenant_id_idx" ON "decision_history" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "decision_history_created_at_idx" ON "decision_history" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "decision_options_decision_id_idx" ON "decision_options" USING btree ("decision_id");--> statement-breakpoint
CREATE INDEX "decision_options_tenant_id_idx" ON "decision_options" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "decision_options_rank_idx" ON "decision_options" USING btree ("rank");--> statement-breakpoint
CREATE INDEX "decision_policies_tenant_id_idx" ON "decision_policies" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "decision_policies_policy_type_idx" ON "decision_policies" USING btree ("policy_type");--> statement-breakpoint
CREATE INDEX "decision_policies_enabled_idx" ON "decision_policies" USING btree ("enabled");--> statement-breakpoint
CREATE INDEX "decision_policies_priority_idx" ON "decision_policies" USING btree ("priority");--> statement-breakpoint
CREATE INDEX "decision_simulations_tenant_id_idx" ON "decision_simulations" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "decision_simulations_decision_id_idx" ON "decision_simulations" USING btree ("decision_id");--> statement-breakpoint
CREATE INDEX "decision_simulations_risk_assessment_id_idx" ON "decision_simulations" USING btree ("risk_assessment_id");--> statement-breakpoint
CREATE INDEX "decision_simulations_created_at_idx" ON "decision_simulations" USING btree ("created_at");