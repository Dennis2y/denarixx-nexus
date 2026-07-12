CREATE TYPE "public"."trust_conflict_severity" AS ENUM('minor', 'moderate', 'major');--> statement-breakpoint
CREATE TYPE "public"."trust_conflict_type" AS ENUM('evidence_contradiction', 'missing_evidence', 'stale_evidence', 'source_disagreement', 'unresolved_limitation');--> statement-breakpoint
CREATE TYPE "public"."trust_dimension" AS ENUM('evidence_quantity', 'source_reliability', 'agreement', 'freshness', 'conflict_penalty');--> statement-breakpoint
CREATE TYPE "public"."trust_level" AS ENUM('VERY_LOW', 'LOW', 'MODERATE', 'HIGH', 'VERY_HIGH');--> statement-breakpoint
CREATE TYPE "public"."trust_subject_type" AS ENUM('risk_assessment', 'decision_assessment');--> statement-breakpoint
CREATE TABLE "trust_assessments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"subject_type" "trust_subject_type" NOT NULL,
	"subject_id" uuid NOT NULL,
	"risk_assessment_id" uuid,
	"decision_assessment_id" uuid,
	"system_id" text NOT NULL,
	"entity_id" text,
	"trust_score" real NOT NULL,
	"trust_level" "trust_level" NOT NULL,
	"evidence_quantity" integer NOT NULL,
	"evidence_quality_score" real NOT NULL,
	"source_reliability_score" real NOT NULL,
	"agreement_score" real NOT NULL,
	"freshness_score" real NOT NULL,
	"conflict_penalty" real NOT NULL,
	"summary" text NOT NULL,
	"limitations" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"generator_version" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trust_conflicts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trust_assessment_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"type" "trust_conflict_type" NOT NULL,
	"severity" "trust_conflict_severity" NOT NULL,
	"description" text NOT NULL,
	"source_ids" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"detected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trust_factors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trust_assessment_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"dimension" "trust_dimension" NOT NULL,
	"raw_value" jsonb NOT NULL,
	"normalized" real NOT NULL,
	"weight" real NOT NULL,
	"contribution" real NOT NULL,
	"rationale" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "decision_assessments" ADD COLUMN "trusted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "risk_assessments" ADD COLUMN "trusted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "trust_assessments" ADD CONSTRAINT "trust_assessments_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trust_assessments" ADD CONSTRAINT "trust_assessments_risk_assessment_id_risk_assessments_id_fk" FOREIGN KEY ("risk_assessment_id") REFERENCES "public"."risk_assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trust_assessments" ADD CONSTRAINT "trust_assessments_decision_assessment_id_decision_assessments_id_fk" FOREIGN KEY ("decision_assessment_id") REFERENCES "public"."decision_assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trust_conflicts" ADD CONSTRAINT "trust_conflicts_trust_assessment_id_trust_assessments_id_fk" FOREIGN KEY ("trust_assessment_id") REFERENCES "public"."trust_assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trust_conflicts" ADD CONSTRAINT "trust_conflicts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trust_factors" ADD CONSTRAINT "trust_factors_trust_assessment_id_trust_assessments_id_fk" FOREIGN KEY ("trust_assessment_id") REFERENCES "public"."trust_assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trust_factors" ADD CONSTRAINT "trust_factors_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "trust_assessments_tenant_subject_idx" ON "trust_assessments" USING btree ("tenant_id","subject_type","subject_id");--> statement-breakpoint
CREATE INDEX "trust_assessments_tenant_id_idx" ON "trust_assessments" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "trust_assessments_system_id_idx" ON "trust_assessments" USING btree ("system_id");--> statement-breakpoint
CREATE INDEX "trust_assessments_entity_id_idx" ON "trust_assessments" USING btree ("entity_id");--> statement-breakpoint
CREATE INDEX "trust_assessments_subject_type_idx" ON "trust_assessments" USING btree ("subject_type");--> statement-breakpoint
CREATE INDEX "trust_assessments_trust_level_idx" ON "trust_assessments" USING btree ("trust_level");--> statement-breakpoint
CREATE INDEX "trust_assessments_risk_assessment_id_idx" ON "trust_assessments" USING btree ("risk_assessment_id");--> statement-breakpoint
CREATE INDEX "trust_assessments_decision_assessment_id_idx" ON "trust_assessments" USING btree ("decision_assessment_id");--> statement-breakpoint
CREATE INDEX "trust_assessments_created_at_idx" ON "trust_assessments" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "trust_conflicts_trust_assessment_id_idx" ON "trust_conflicts" USING btree ("trust_assessment_id");--> statement-breakpoint
CREATE INDEX "trust_conflicts_tenant_id_idx" ON "trust_conflicts" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "trust_conflicts_type_idx" ON "trust_conflicts" USING btree ("type");--> statement-breakpoint
CREATE INDEX "trust_conflicts_severity_idx" ON "trust_conflicts" USING btree ("severity");--> statement-breakpoint
CREATE INDEX "trust_factors_trust_assessment_id_idx" ON "trust_factors" USING btree ("trust_assessment_id");--> statement-breakpoint
CREATE INDEX "trust_factors_tenant_id_idx" ON "trust_factors" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "trust_factors_dimension_idx" ON "trust_factors" USING btree ("dimension");--> statement-breakpoint
CREATE INDEX "decision_assessments_trusted_at_idx" ON "decision_assessments" USING btree ("trusted_at");--> statement-breakpoint
CREATE INDEX "risk_assessments_trusted_at_idx" ON "risk_assessments" USING btree ("trusted_at");