import { z } from "zod";

/**
 * The five deterministic narrative audiences the Phase 6 spec names.
 * Each is a template-filled string built the same way
 * @denarixx/risk-explanations' buildSummary/buildRecommendation build
 * theirs: concrete fields substituted into a fixed template, never a
 * model call, so the same report always produces the exact same text.
 */
export const NARRATIVE_AUDIENCES = ["executive", "technical", "operator", "auditor", "developer_summary"] as const;
export type NarrativeAudience = (typeof NARRATIVE_AUDIENCES)[number];
export const narrativeAudienceSchema = z.enum(NARRATIVE_AUDIENCES);

export const narrativeSchema = z.object({
  audience: narrativeAudienceSchema,
  text: z.string().min(1)
});
export type Narrative = z.infer<typeof narrativeSchema>;
