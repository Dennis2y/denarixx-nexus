import type { StoredEvent } from "@denarixx/operational-memory";

export interface CorrelationGroupSummary {
  id: string;
  tenantId: string;
  firstEventAt: string;
  lastActivityAt: string;
  eventCount: number;
  matchedKeys: string[];
  /** Purely time-derived, not a stored state machine - see correlationGroups schema doc. */
  status: "active" | "closed";
  createdAt: string;
  updatedAt: string;
}

export interface CorrelateEventResult {
  /** null when the event did not match anything and was not added to any group. */
  groupId: string | null;
  matchedOn: string[];
  /** ids of any pre-existing groups that were merged into groupId as a result of this event bridging them. */
  mergedGroupIds: string[];
}

export interface EventGraph {
  event: StoredEvent;
  evidence: StoredEvent["evidence"];
  relatedEvents: StoredEvent[];
  correlationGroup: CorrelationGroupSummary | null;
  /** A small chronological window around `event`, independent of correlation group membership. */
  timelineWindow: StoredEvent[];
}
