CREATE TYPE "public"."evidence_source_type" AS ENUM('event', 'correlation_group', 'timeline', 'risk_rule', 'risk_assessment', 'decision_policy', 'historical_decision');--> statement-breakpoint
CREATE TYPE "public"."explanation_subject_type" AS ENUM('risk_assessment', 'decision_assessment');--> statement-breakpoint
CREATE TYPE "public"."narrative_audience" AS ENUM('executive', 'technical', 'operator', 'auditor', 'developer_summary');--> statement-breakpoint
CREATE TYPE "public"."reasoning_trace_type" AS ENUM('rule', 'risk', 'policy', 'decision', 'timeline', 'correlation');--> statement-breakpoint
CREATE TYPE "public"."visual_graph_type" AS ENUM('decision_tree', 'reasoning_graph', 'timeline_graph', 'evidence_graph', 'dependency_graph');--> statement-breakpoint
CREATE TABLE "decision_traces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"explanation_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"decision_assessment_id" uuid NOT NULL,
	"step_order" integer NOT NULL,
	"step_kind" text NOT NULL,
	"description" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "evidence_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"explanation_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"reasoning_step_id" uuid,
	"source_type" "evidence_source_type" NOT NULL,
	"source_id" text NOT NULL,
	"description" text NOT NULL,
	"value" jsonb,
	"captured_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "explanations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"subject_type" "explanation_subject_type" NOT NULL,
	"subject_id" uuid NOT NULL,
	"risk_assessment_id" uuid,
	"decision_assessment_id" uuid,
	"system_id" text NOT NULL,
	"entity_id" text,
	"summary" text NOT NULL,
	"narrative_executive" text NOT NULL,
	"narrative_technical" text NOT NULL,
	"narrative_operator" text NOT NULL,
	"narrative_auditor" text NOT NULL,
	"narrative_developer_summary" text NOT NULL,
	"reasoning_chain" jsonb NOT NULL,
	"evidence_links" jsonb NOT NULL,
	"rule_matches" jsonb NOT NULL,
	"policy_matches" jsonb NOT NULL,
	"visual_graphs" jsonb NOT NULL,
	"confidence" real NOT NULL,
	"evidence_completeness" real NOT NULL,
	"contributing_factors" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"limitations" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"generator_version" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "policy_matches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"explanation_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"policy_id" uuid,
	"policy_name" text NOT NULL,
	"effect" "decision_policy_effect" NOT NULL,
	"matched" boolean NOT NULL,
	"blocked" boolean NOT NULL,
	"required_approval_roles" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reasoning_steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"explanation_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"step_order" integer NOT NULL,
	"trace_type" "reasoning_trace_type" NOT NULL,
	"description" text NOT NULL,
	"source_id" text,
	"occurred_at" timestamp with time zone,
	"detail" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "risk_traces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"explanation_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"risk_assessment_id" uuid NOT NULL,
	"step_order" integer NOT NULL,
	"step_kind" text NOT NULL,
	"description" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rule_matches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"explanation_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"rule_id" uuid,
	"rule_name" text NOT NULL,
	"risk_type" text NOT NULL,
	"category" text NOT NULL,
	"matched" boolean NOT NULL,
	"condition_summary" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "decision_traces" ADD CONSTRAINT "decision_traces_explanation_id_explanations_id_fk" FOREIGN KEY ("explanation_id") REFERENCES "public"."explanations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_traces" ADD CONSTRAINT "decision_traces_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_traces" ADD CONSTRAINT "decision_traces_decision_assessment_id_decision_assessments_id_fk" FOREIGN KEY ("decision_assessment_id") REFERENCES "public"."decision_assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_links" ADD CONSTRAINT "evidence_links_explanation_id_explanations_id_fk" FOREIGN KEY ("explanation_id") REFERENCES "public"."explanations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_links" ADD CONSTRAINT "evidence_links_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_links" ADD CONSTRAINT "evidence_links_reasoning_step_id_reasoning_steps_id_fk" FOREIGN KEY ("reasoning_step_id") REFERENCES "public"."reasoning_steps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "explanations" ADD CONSTRAINT "explanations_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "explanations" ADD CONSTRAINT "explanations_risk_assessment_id_risk_assessments_id_fk" FOREIGN KEY ("risk_assessment_id") REFERENCES "public"."risk_assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "explanations" ADD CONSTRAINT "explanations_decision_assessment_id_decision_assessments_id_fk" FOREIGN KEY ("decision_assessment_id") REFERENCES "public"."decision_assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "policy_matches" ADD CONSTRAINT "policy_matches_explanation_id_explanations_id_fk" FOREIGN KEY ("explanation_id") REFERENCES "public"."explanations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "policy_matches" ADD CONSTRAINT "policy_matches_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "policy_matches" ADD CONSTRAINT "policy_matches_policy_id_decision_policies_id_fk" FOREIGN KEY ("policy_id") REFERENCES "public"."decision_policies"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reasoning_steps" ADD CONSTRAINT "reasoning_steps_explanation_id_explanations_id_fk" FOREIGN KEY ("explanation_id") REFERENCES "public"."explanations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reasoning_steps" ADD CONSTRAINT "reasoning_steps_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_traces" ADD CONSTRAINT "risk_traces_explanation_id_explanations_id_fk" FOREIGN KEY ("explanation_id") REFERENCES "public"."explanations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_traces" ADD CONSTRAINT "risk_traces_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_traces" ADD CONSTRAINT "risk_traces_risk_assessment_id_risk_assessments_id_fk" FOREIGN KEY ("risk_assessment_id") REFERENCES "public"."risk_assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rule_matches" ADD CONSTRAINT "rule_matches_explanation_id_explanations_id_fk" FOREIGN KEY ("explanation_id") REFERENCES "public"."explanations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rule_matches" ADD CONSTRAINT "rule_matches_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rule_matches" ADD CONSTRAINT "rule_matches_rule_id_risk_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."risk_rules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "decision_traces_explanation_id_idx" ON "decision_traces" USING btree ("explanation_id");--> statement-breakpoint
CREATE INDEX "decision_traces_tenant_id_idx" ON "decision_traces" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "decision_traces_decision_assessment_id_idx" ON "decision_traces" USING btree ("decision_assessment_id");--> statement-breakpoint
CREATE INDEX "evidence_links_explanation_id_idx" ON "evidence_links" USING btree ("explanation_id");--> statement-breakpoint
CREATE INDEX "evidence_links_tenant_id_idx" ON "evidence_links" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "evidence_links_reasoning_step_id_idx" ON "evidence_links" USING btree ("reasoning_step_id");--> statement-breakpoint
CREATE INDEX "evidence_links_source_type_idx" ON "evidence_links" USING btree ("source_type");--> statement-breakpoint
CREATE INDEX "evidence_links_source_id_idx" ON "evidence_links" USING btree ("source_id");--> statement-breakpoint
CREATE UNIQUE INDEX "explanations_tenant_subject_idx" ON "explanations" USING btree ("tenant_id","subject_type","subject_id");--> statement-breakpoint
CREATE INDEX "explanations_tenant_id_idx" ON "explanations" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "explanations_system_id_idx" ON "explanations" USING btree ("system_id");--> statement-breakpoint
CREATE INDEX "explanations_entity_id_idx" ON "explanations" USING btree ("entity_id");--> statement-breakpoint
CREATE INDEX "explanations_subject_type_idx" ON "explanations" USING btree ("subject_type");--> statement-breakpoint
CREATE INDEX "explanations_risk_assessment_id_idx" ON "explanations" USING btree ("risk_assessment_id");--> statement-breakpoint
CREATE INDEX "explanations_decision_assessment_id_idx" ON "explanations" USING btree ("decision_assessment_id");--> statement-breakpoint
CREATE INDEX "explanations_created_at_idx" ON "explanations" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "policy_matches_explanation_id_idx" ON "policy_matches" USING btree ("explanation_id");--> statement-breakpoint
CREATE INDEX "policy_matches_tenant_id_idx" ON "policy_matches" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "policy_matches_policy_id_idx" ON "policy_matches" USING btree ("policy_id");--> statement-breakpoint
CREATE INDEX "reasoning_steps_explanation_id_idx" ON "reasoning_steps" USING btree ("explanation_id");--> statement-breakpoint
CREATE INDEX "reasoning_steps_tenant_id_idx" ON "reasoning_steps" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "reasoning_steps_trace_type_idx" ON "reasoning_steps" USING btree ("trace_type");--> statement-breakpoint
CREATE INDEX "reasoning_steps_step_order_idx" ON "reasoning_steps" USING btree ("step_order");--> statement-breakpoint
CREATE INDEX "risk_traces_explanation_id_idx" ON "risk_traces" USING btree ("explanation_id");--> statement-breakpoint
CREATE INDEX "risk_traces_tenant_id_idx" ON "risk_traces" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "risk_traces_risk_assessment_id_idx" ON "risk_traces" USING btree ("risk_assessment_id");--> statement-breakpoint
CREATE INDEX "rule_matches_explanation_id_idx" ON "rule_matches" USING btree ("explanation_id");--> statement-breakpoint
CREATE INDEX "rule_matches_tenant_id_idx" ON "rule_matches" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "rule_matches_rule_id_idx" ON "rule_matches" USING btree ("rule_id");