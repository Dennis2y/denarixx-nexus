import type { TenantContext } from "@denarixx/shared-types";
import type { EventRecord } from "@denarixx/operational-memory";
import type { IncidentIntelligence } from "@denarixx/incident-intelligence";
import type { EventBroadcaster } from "./eventBroadcaster.js";
import type { MetricsCollector } from "./metrics.js";

export interface StreamProcessorJob {
  tenant: TenantContext;
  event: EventRecord;
}

export interface StreamProcessorLogger {
  warn: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
}

const DEFAULT_MAX_QUEUE_SIZE = 1000;
const DEFAULT_CONCURRENCY = 4;

/**
 * Decouples event ingestion from correlation + live-bus publish.
 * `enqueue` is a synchronous, non-blocking push onto a bounded in-memory
 * queue - a POST /api/v1/events response never waits on this. A small
 * pool of async workers drains the queue continuously in the background.
 *
 * Correlation is best-effort from this processor's point of view: the
 * event is already durably stored by the time it reaches this queue
 * (ingestion already committed the transaction), so a correlation error
 * here is logged and the event is still published to live subscribers
 * with `correlation: null` - it never disappears and never blocks other
 * queued work.
 *
 * Backpressure strategy: if the queue is full when `enqueue` is called,
 * the *oldest* pending job is dropped in favor of the newest one
 * ("drop-oldest"), and the drop is recorded in metrics
 * (`droppedQueueJobsTotal`). This is a deliberate choice: ingestion must
 * never be slowed down or rejected because this best-effort pipeline is
 * behind, so under sustained overload this queue sheds the oldest,
 * least-recent work rather than growing unbounded or exerting backpressure
 * on the Event Gateway.
 */
export function createStreamProcessor(deps: {
  incidentIntelligence: IncidentIntelligence;
  broadcaster: EventBroadcaster;
  metrics: MetricsCollector;
  logger: StreamProcessorLogger;
  maxQueueSize?: number;
  concurrency?: number;
}) {
  const maxQueueSize = deps.maxQueueSize ?? DEFAULT_MAX_QUEUE_SIZE;
  const concurrency = deps.concurrency ?? DEFAULT_CONCURRENCY;

  const queue: StreamProcessorJob[] = [];
  let activeWorkers = 0;
  let stopped = false;

  deps.metrics.setQueueDepthProvider(() => queue.length);
  deps.metrics.setStreamClientsProvider(() => deps.broadcaster.clientCounts());

  async function runWorker() {
    try {
      while (!stopped) {
        const job = queue.shift();
        if (!job) break;

        const startedAt = Date.now();
        let correlation: Awaited<ReturnType<IncidentIntelligence["correlateEvent"]>> | null = null;
        try {
          correlation = await deps.incidentIntelligence.correlateEvent(job.tenant, job.event);
        } catch (err) {
          deps.logger.error(
            { err, eventId: job.event.eventId, tenantId: job.tenant.tenantId },
            "correlation failed for event; publishing to the live bus without correlation info"
          );
        }

        deps.broadcaster.publish(job.tenant.tenantId, job.event, correlation);
        deps.metrics.recordCorrelationProcessed(Date.now() - startedAt);
      }
    } finally {
      activeWorkers -= 1;
    }
  }

  function scheduleWorkers() {
    while (!stopped && activeWorkers < concurrency && queue.length > 0) {
      activeWorkers += 1;
      void runWorker();
    }
  }

  return {
    enqueue(job: StreamProcessorJob) {
      if (queue.length >= maxQueueSize) {
        const dropped = queue.shift();
        deps.metrics.recordDroppedQueueJob();
        deps.logger.warn(
          { droppedEventId: dropped?.event.eventId, maxQueueSize },
          "stream processor queue full: dropped the oldest pending job"
        );
      }
      queue.push(job);
      scheduleWorkers();
    },
    queueDepth(): number {
      return queue.length;
    },
    /** Test/shutdown helper: resolves once the queue has fully drained. */
    async drain(): Promise<void> {
      while (queue.length > 0 || activeWorkers > 0) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    },
    stop() {
      stopped = true;
    }
  };
}

export type StreamProcessor = ReturnType<typeof createStreamProcessor>;
