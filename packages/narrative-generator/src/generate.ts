import type { NarrativeInput } from "./input.js";
import { buildExecutiveNarrative } from "./executive.js";
import { buildTechnicalNarrative } from "./technical.js";
import { buildOperatorNarrative } from "./operator.js";
import { buildAuditorNarrative } from "./auditor.js";
import { buildDeveloperSummaryNarrative } from "./developer.js";

export interface GeneratedNarratives {
  executive: string;
  technical: string;
  operator: string;
  auditor: string;
  developerSummary: string;
}

/** Builds all five deterministic narrative audiences in one call - the report's five narrative* fields. */
export function generateNarratives(input: NarrativeInput): GeneratedNarratives {
  return {
    executive: buildExecutiveNarrative(input),
    technical: buildTechnicalNarrative(input),
    operator: buildOperatorNarrative(input),
    auditor: buildAuditorNarrative(input),
    developerSummary: buildDeveloperSummaryNarrative(input)
  };
}
