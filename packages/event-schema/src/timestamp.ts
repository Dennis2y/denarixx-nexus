import { z } from "zod";

/**
 * Accepts any string Date.parse() can understand as ISO 8601, rather than
 * zod's stricter built-in `.datetime()` (which rejects some legal ISO 8601
 * variants producers may reasonably send, e.g. without explicit millis).
 * Rejects the field outright if it isn't parseable at all.
 */
export const isoTimestampSchema = z.string().refine(
  (value) => !Number.isNaN(Date.parse(value)),
  { message: "must be a valid ISO 8601 timestamp" }
);
