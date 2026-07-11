/**
 * Real, measured operational metrics only - counters, gauges, and rolling
 * rates/averages computed from actual events that happened in this
 * process. Nothing here is inferred, estimated by a model, or presented
 * as a conclusion; it is direct instrumentation of the stream pipeline.
 */

const DEFAULT_RATE_WINDOW_MS = 60_000;
const DEFAULT_LATENCY_SAMPLE_SIZE = 500;

class RollingRate {
  private timestamps: number[] = [];
  constructor(private readonly windowMs: number = DEFAULT_RATE_WINDOW_MS) {}

  private prune(now: number) {
    const cutoff = now - this.windowMs;
    while (this.timestamps.length > 0 && this.timestamps[0]! < cutoff) {
      this.timestamps.shift();
    }
  }

  record(at: number = Date.now()) {
    this.timestamps.push(at);
    this.prune(at);
  }

  perSecond(now: number = Date.now()): number {
    this.prune(now);
    const value = this.timestamps.length / (this.windowMs / 1000);
    return Math.round(value * 100) / 100;
  }
}

class RollingAverage {
  private samples: number[] = [];
  constructor(private readonly maxSamples: number = DEFAULT_LATENCY_SAMPLE_SIZE) {}

  record(value: number) {
    this.samples.push(value);
    if (this.samples.length > this.maxSamples) this.samples.shift();
  }

  average(): number | null {
    if (this.samples.length === 0) return null;
    const total = this.samples.reduce((sum, v) => sum + v, 0);
    return Math.round((total / this.samples.length) * 100) / 100;
  }
}

export interface MetricsSnapshot {
  uptimeSeconds: number;
  eventsIngestedTotal: number;
  eventsIngestedPerSecond: number;
  correlationsProcessedTotal: number;
  correlationsProcessedPerSecond: number;
  droppedQueueJobsTotal: number;
  queueDepth: number;
  streamClients: { sse: number; websocket: number; total: number };
  avgIngestionLatencyMs: number | null;
  avgProcessingLatencyMs: number | null;
}

/**
 * `setQueueDepthProvider` / `setStreamClientsProvider` let the stream
 * processor and event broadcaster register themselves as gauge sources
 * without this module needing to import (and create a dependency cycle
 * with) either of them.
 */
export function createMetricsCollector() {
  const startedAt = Date.now();

  let eventsIngestedTotal = 0;
  let correlationsProcessedTotal = 0;
  let droppedQueueJobsTotal = 0;

  const ingestionRate = new RollingRate();
  const correlationRate = new RollingRate();
  const ingestionLatency = new RollingAverage();
  const processingLatency = new RollingAverage();

  let queueDepthProvider: () => number = () => 0;
  let streamClientsProvider: () => { sse: number; websocket: number } = () => ({ sse: 0, websocket: 0 });

  return {
    recordEventIngested(latencyMs?: number) {
      eventsIngestedTotal += 1;
      ingestionRate.record();
      if (typeof latencyMs === "number") ingestionLatency.record(latencyMs);
    },
    recordCorrelationProcessed(latencyMs?: number) {
      correlationsProcessedTotal += 1;
      correlationRate.record();
      if (typeof latencyMs === "number") processingLatency.record(latencyMs);
    },
    recordDroppedQueueJob() {
      droppedQueueJobsTotal += 1;
    },
    setQueueDepthProvider(fn: () => number) {
      queueDepthProvider = fn;
    },
    setStreamClientsProvider(fn: () => { sse: number; websocket: number }) {
      streamClientsProvider = fn;
    },
    snapshot(): MetricsSnapshot {
      const clients = streamClientsProvider();
      return {
        uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
        eventsIngestedTotal,
        eventsIngestedPerSecond: ingestionRate.perSecond(),
        correlationsProcessedTotal,
        correlationsProcessedPerSecond: correlationRate.perSecond(),
        droppedQueueJobsTotal,
        queueDepth: queueDepthProvider(),
        streamClients: { sse: clients.sse, websocket: clients.websocket, total: clients.sse + clients.websocket },
        avgIngestionLatencyMs: ingestionLatency.average(),
        avgProcessingLatencyMs: processingLatency.average()
      };
    }
  };
}

export type MetricsCollector = ReturnType<typeof createMetricsCollector>;
