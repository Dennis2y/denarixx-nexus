ALTER TABLE "trust_assessments" ADD COLUMN "factors" jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "trust_assessments" ADD COLUMN "conflicts" jsonb NOT NULL;