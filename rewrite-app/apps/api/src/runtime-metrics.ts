import { type RuntimeOperationalEvent } from "@testcenter-rewrite-app/contracts";

const MAX_RUNTIME_OPERATIONAL_EVENTS = 100;
type RuntimeMetrics = {
  startedAt: string;
  activeRequests: number;
  totalRequests: number;
  completedRequests: number;
  abortedRequests: number;
  requestCountsByMethod: Record<string, number>;
  requestCountsByRoute: Record<string, number>;
  responseCountsByStatusCode: Record<string, number>;
  requestLatencyByRoute: Record<string, RouteLatencySummary>;
  errorCounts: {
    firstSlice: number;
    invalidJson: number;
    requestBodyTooLarge: number;
    routeNotFound: number;
    storageNotReady: number;
    internal: number;
  };
};

type RouteLatencySummary = {
  count: number;
  totalMs: number;
  maxMs: number;
  bucketCounts: Record<string, number>;
};

export const REQUEST_LATENCY_BUCKETS_MS = [5, 10, 25, 50, 100, 250, 500, 1_000, 2_500, 5_000];

export const createRuntimeMetrics = (): RuntimeMetrics => ({
  startedAt: new Date().toISOString(),
  activeRequests: 0,
  totalRequests: 0,
  completedRequests: 0,
  abortedRequests: 0,
  requestCountsByMethod: {},
  requestCountsByRoute: {},
  responseCountsByStatusCode: {},
  requestLatencyByRoute: {},
  errorCounts: {
    firstSlice: 0,
    invalidJson: 0,
    requestBodyTooLarge: 0,
    routeNotFound: 0,
    storageNotReady: 0,
    internal: 0
  }
});

const appendRuntimeOperationalEvent = (
  target: RuntimeOperationalEvent[],
  event: RuntimeOperationalEvent
): void => {
  target.push(event);
  if (target.length > MAX_RUNTIME_OPERATIONAL_EVENTS) {
    target.splice(0, target.length - MAX_RUNTIME_OPERATIONAL_EVENTS);
  }
};

export const incrementCounter = (
  counters: Record<string, number>,
  key: string | number
): void => {
  const normalizedKey = String(key);
  counters[normalizedKey] = (counters[normalizedKey] ?? 0) + 1;
};

const createRouteLatencySummary = (): RouteLatencySummary => ({
  count: 0,
  totalMs: 0,
  maxMs: 0,
  bucketCounts: {}
});

export const recordRouteLatency = (
  metrics: RuntimeMetrics,
  route: string,
  durationMs: number
): void => {
  const summary =
    metrics.requestLatencyByRoute[route] ??
    (metrics.requestLatencyByRoute[route] = createRouteLatencySummary());
  summary.count += 1;
  summary.totalMs += durationMs;
  summary.maxMs = Math.max(summary.maxMs, durationMs);

  for (const bucket of REQUEST_LATENCY_BUCKETS_MS) {
    if (durationMs <= bucket) {
      incrementCounter(summary.bucketCounts, bucket);
    }
  }

  incrementCounter(summary.bucketCounts, "+Inf");
};

export const getProcessMemorySnapshot = () => {
  const usage = process.memoryUsage();
  return {
    rssBytes: usage.rss,
    heapTotalBytes: usage.heapTotal,
    heapUsedBytes: usage.heapUsed,
    externalBytes: usage.external,
    arrayBuffersBytes: usage.arrayBuffers
  };
};

export const escapePrometheusLabelValue = (value: string): string =>
  value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");

export const logStructured = (
  level: "info" | "error",
  event: string,
  details: Record<string, unknown>
): void => {
  const line = JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    event,
    ...details
  });

  if (level === "error") {
    process.stderr.write(`${line}\n`);
    return;
  }

  process.stdout.write(`${line}\n`);
};

export const recordRuntimeOperationalEvent = (
  runtime: { recentOperationalEvents: RuntimeOperationalEvent[] },
  level: "info" | "error",
  event: string,
  details: Record<string, unknown>
): void => {
  appendRuntimeOperationalEvent(runtime.recentOperationalEvents, {
    occurredAt: new Date().toISOString(),
    level,
    event,
    details
  });
  logStructured(level, event, details);
};
