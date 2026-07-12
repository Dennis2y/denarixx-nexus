import { z } from "zod";
import { decisionTypeSchema } from "./type.js";

/** One candidate's pros/cons - the structured form of the Phase 5 spec's own worked example (Restart/Shutdown/Continue Monitoring, each with Pros/Cons). */
export const tradeOffEntrySchema = z.object({
  decisionType: decisionTypeSchema,
  pros: z.array(z.string().min(1)),
  cons: z.array(z.string().min(1))
});
export type TradeOffEntry = z.infer<typeof tradeOffEntrySchema>;

/** Every candidate option gets an entry, not just the chosen one - "every recommendation must explain trade-offs" means trade-offs across the full option set, so the caller can see what was weighed, not only what won. */
export const tradeOffAnalysisSchema = z.array(tradeOffEntrySchema);
export type TradeOffAnalysis = z.infer<typeof tradeOffAnalysisSchema>;
