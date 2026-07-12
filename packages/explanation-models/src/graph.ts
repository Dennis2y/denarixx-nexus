import { z } from "zod";

/**
 * The five visual reasoning graph types the Phase 6 spec names, for UI
 * consumption. Every graph is built directly from the same
 * already-computed reasoningChain/evidenceLinks/ruleMatches/policyMatches
 * data the rest of the report carries - nodes/edges are a re-projection
 * of existing facts, not a new computation.
 */
export const VISUAL_GRAPH_TYPES = [
  "decision_tree",
  "reasoning_graph",
  "timeline_graph",
  "evidence_graph",
  "dependency_graph"
] as const;
export type VisualGraphType = (typeof VISUAL_GRAPH_TYPES)[number];
export const visualGraphTypeSchema = z.enum(VISUAL_GRAPH_TYPES);

export const graphNodeSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  kind: z.string().min(1),
  data: z.record(z.string(), z.unknown())
});
export type GraphNode = z.infer<typeof graphNodeSchema>;

export const graphEdgeSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  label: z.string().nullable(),
  kind: z.string().min(1)
});
export type GraphEdge = z.infer<typeof graphEdgeSchema>;

export const visualGraphSchema = z.object({
  graphType: visualGraphTypeSchema,
  nodes: z.array(graphNodeSchema),
  edges: z.array(graphEdgeSchema)
});
export type VisualGraph = z.infer<typeof visualGraphSchema>;
