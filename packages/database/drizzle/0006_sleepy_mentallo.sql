ALTER TABLE "decision_assessments" ADD COLUMN "explained_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "risk_assessments" ADD COLUMN "explained_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "decision_assessments_explained_at_idx" ON "decision_assessments" USING btree ("explained_at");--> statement-breakpoint
CREATE INDEX "risk_assessments_explained_at_idx" ON "risk_assessments" USING btree ("explained_at");