import { z } from "zod";

/** A human operator's note on a risk assessment - never machine-generated. */
export const riskAnnotationSchema = z.object({
  id: z.string().min(1),
  riskId: z.string().min(1),
  tenantId: z.string().min(1),
  authorApiKeyId: z.string().min(1),
  note: z.string().min(1).max(4000),
  createdAt: z.string()
});
export type RiskAnnotation = z.infer<typeof riskAnnotationSchema>;

export const riskAnnotationInputSchema = z.object({
  note: z.string().min(1).max(4000)
});
export type RiskAnnotationInput = z.infer<typeof riskAnnotationInputSchema>;
