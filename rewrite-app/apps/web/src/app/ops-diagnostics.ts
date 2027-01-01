import { formatDateTime } from "./study-date";
import type { GetRuntimeConfigResponse, GetRuntimeDiagnosticsResponse } from "@testcenter-rewrite-app/contracts";
import type { RecordCollectionItem } from "./record-collection";
import type { SummaryCard } from "./rewrite-app-shell.types";
import { parseJsonDocument, readNumberValue, readStringValue } from "./rewrite-app-shell.readers";
import type { RewriteAppUiStateService } from "./rewrite-app-ui-state.service";

export type RuntimeMetricsPayload = {
  runtime: {
    startedAt: string;
    uptimeSeconds: number;
    lifecycle: {
      phase: "running" | "draining";
      shutdownRequestedAt: string | null;
    };
    activeRequests: number;
    totalRequests: number;
    completedRequests: number;
  };
  memory: {
    rssBytes: number;
    heapTotalBytes: number;
    heapUsedBytes: number;
    externalBytes: number;
    arrayBuffersBytes: number;
  };
  storage: {
    kind: string;
    schemaVersion: number | null;
  };
  requestCountsByMethod: Record<string, number>;
  requestCountsByRoute: Record<string, number>;
  responseCountsByStatusCode: Record<string, number>;
  requestLatencyByRoute: Record<
    string,
    {
      count: number;
      totalMs: number;
      maxMs: number;
      bucketCounts: Record<string, number>;
    }
  >;
  errorCounts: Record<string, number>;
};

type RuntimeHealthPayload = {
  manifest?: {
    capabilities?: string[];
    routes?: Record<string, unknown>;
  };
};

export function readinessItems(ops: RewriteAppUiStateService["ops"]): RecordCollectionItem[] {
  const health = parseJsonDocument(ops.runtimeHealthView);
  const healthStatus = readStringValue(health, ["health", "status"]) ?? "unknown";
  const readinessStatus = readStringValue(health, ["readiness", "status"]) ?? "unknown";
  const buildCommit =
    readStringValue(health, ["manifest", "build", "commitSha"]) ?? "n/a";

  return [
    {
      headline: readinessStatus,
      subline: `health ${healthStatus}`,
      badges: [ops.storageKind, `schema ${ops.storageSchemaVersion}`],
      rows: [
        { label: "Build Commit", value: buildCommit },
        {
          label: "Build Timestamp",
          value: readStringValue(health, ["manifest", "build", "builtAt"]) ?? "n/a"
        }
      ]
    }
  ];
}

export function runtimeSurfaceItems(ops: RewriteAppUiStateService["ops"]): RecordCollectionItem[] {
  const health = parseJsonDocument(ops.runtimeHealthView);
  const healthStatus = readStringValue(health, ["health", "status"]) ?? "unknown";
  const readinessStatus = readStringValue(health, ["readiness", "status"]) ?? "unknown";
  const phase = readStringValue(health, ["manifest", "phase"]) ?? "unknown";
  const storageKind =
    readStringValue(health, ["manifest", "storage", "kind"]) ?? ops.storageKind;
  const storageSchemaVersion =
    readStringValue(health, ["manifest", "storage", "schemaVersion"]) ??
    String(ops.storageSchemaVersion);
  const routeGroups = readStringValue(health, ["manifest", "routes"]) ?? "n/a";

  return [
    {
      headline: phase,
      subline: `health ${healthStatus} · readiness ${readinessStatus}`,
      badges: [storageKind, `schema ${storageSchemaVersion}`],
      rows: [
        {
          label: "Route Groups",
          value: routeGroups
        },
        {
          label: "Build Commit",
          value: readStringValue(health, ["manifest", "build", "commitSha"]) ?? "n/a"
        },
        {
          label: "Build Timestamp",
          value: readStringValue(health, ["manifest", "build", "builtAt"]) ?? "n/a"
        }
      ]
    }
  ];
}

export function buildIdentityItems(ops: RewriteAppUiStateService["ops"]): RecordCollectionItem[] {
  const health = parseJsonDocument(ops.runtimeHealthView);
  const phase = readStringValue(health, ["manifest", "phase"]) ?? "unknown";
  const buildCommit =
    readStringValue(health, ["manifest", "build", "commitSha"]) ?? "n/a";
  const buildTimestamp =
    readStringValue(health, ["manifest", "build", "builtAt"]) ?? "n/a";

  return [
    {
      headline: buildCommit,
      subline: phase,
      badges: [ops.storageKind, `schema ${ops.storageSchemaVersion}`],
      rows: [
        {
          label: "Build Timestamp",
          value: buildTimestamp
        },
        {
          label: "Readiness",
          value: ops.readinessBadge
        }
      ]
    }
  ];
}

export function manifestCapabilityItems(ops: RewriteAppUiStateService["ops"]): RecordCollectionItem[] {
  const manifest = parseJsonDocument<RuntimeHealthPayload>(
    ops.runtimeHealthView
  )?.manifest;
  const capabilities = manifest?.capabilities ?? [];
  if (capabilities.length === 0) {
    return [];
  }

  const groupedCapabilities = capabilities.reduce<Record<string, string[]>>(
    (groups, capability) => {
      const groupName = capabilityGroupName(capability);
      groups[groupName] = [...(groups[groupName] ?? []), capability];
      return groups;
    },
    {}
  );

  return Object.entries(groupedCapabilities)
    .sort(
      (left, right) =>
        right[1].length - left[1].length || left[0].localeCompare(right[0])
    )
    .map(([groupName, groupCapabilities]) => ({
      headline: groupName,
      subline: `${groupCapabilities.length} capability(s)`,
      badges: groupCapabilities.slice(0, 3).map(capability =>
        humanizeKey(capability)
      ),
      rows: [
        {
          label: "Capabilities",
          value: groupCapabilities.map(capability => humanizeKey(capability)).join(", ")
        },
        {
          label: "Manifest Coverage",
          value: `${capabilities.length} total advertised capability(s)`
        }
      ]
    }));
}

export function manifestRouteGroupItems(ops: RewriteAppUiStateService["ops"]): RecordCollectionItem[] {
  const manifest = parseJsonDocument<RuntimeHealthPayload>(
    ops.runtimeHealthView
  )?.manifest;
  const routeGroups = manifest?.routes ?? {};

  return Object.entries(routeGroups)
    .sort(([leftGroup], [rightGroup]) => leftGroup.localeCompare(rightGroup))
    .map(([groupName, routes]) => {
      const routeNames = flattenRouteNames(routes);
      const listedRouteNames = routeNames.slice(0, 8);
      const hiddenRouteCount = Math.max(
        routeNames.length - listedRouteNames.length,
        0
      );
      return {
        headline: humanizeKey(groupName),
        subline: `${countRouteLeaves(routes)} route(s)`,
        badges: routeNames.slice(0, 3).map(routeName => humanizeKey(routeName)),
        rows: [
          {
            label: "Route Names",
            value: listedRouteNames.map(routeName => humanizeKey(routeName)).join(", ")
          },
          {
            label: "Total Routes",
            value: String(routeNames.length)
          },
          {
            label: "Listed Routes",
            value: String(listedRouteNames.length)
          },
          {
            label: "Hidden Routes",
            value: String(hiddenRouteCount)
          },
          {
            label: "Raw Group",
            value: groupName
          }
        ]
      } satisfies RecordCollectionItem;
    });
}

export function lifecycleItems(ops: RewriteAppUiStateService["ops"]): RecordCollectionItem[] {
  const diagnostics = parseJsonDocument<GetRuntimeDiagnosticsResponse>(
    ops.runtimeDiagnosticsView
  );
  const runtime = diagnostics?.runtime;
  if (!runtime) {
    return [];
  }

  return [
    {
      headline: runtime.lifecycle.phase,
      subline: `${runtime.uptimeSeconds.toFixed(1)}s uptime`,
      badges: [
        `${runtime.activeRequests} active`,
        `${runtime.completedRequests} completed`
      ],
      rows: [
        {
          label: "Started",
          value: formatDateTime(runtime.startedAt)
        },
        {
          label: "Shutdown Requested",
          value: runtime.lifecycle.shutdownRequestedAt
            ? formatDateTime(runtime.lifecycle.shutdownRequestedAt)
            : "no"
        },
        {
          label: "Total Requests",
          value: String(runtime.totalRequests)
        }
      ]
    }
  ];
}

export function runtimeDiagnosticsItems(ops: RewriteAppUiStateService["ops"]): RecordCollectionItem[] {
  const payload = parseJsonDocument<GetRuntimeDiagnosticsResponse>(
    ops.runtimeDiagnosticsView
  );
  return (
    payload?.recentEvents.map(event => ({
      headline: event.event,
      subline: formatDateTime(event.occurredAt),
      badges: [event.level],
      rows: Object.entries(event.details).map(([key, value]) => ({
        label: humanizeKey(key),
        value: stringifyValue(value)
      }))
    })) ?? []
  );
}

export function operationalEventSummaryItems(ops: RewriteAppUiStateService["ops"]): RecordCollectionItem[] {
  const payload = parseJsonDocument<GetRuntimeDiagnosticsResponse>(
    ops.runtimeDiagnosticsView
  );
  if (!payload) {
    return [];
  }

  const infoCount = payload.recentEvents.filter(event => event.level === "info").length;
  const errorCount = payload.recentEvents.filter(event => event.level === "error").length;
  const latestEvent = payload.recentEvents[0];

  return [
    {
      headline: latestEvent?.event ?? "no events",
      subline: latestEvent ? formatDateTime(latestEvent.occurredAt) : "n/a",
      badges: [`${infoCount} info`, `${errorCount} error`],
      rows: [
        {
          label: "Recent Event Count",
          value: String(payload.recentEvents.length)
        },
        {
          label: "Latest Level",
          value: latestEvent?.level ?? "n/a"
        },
        {
          label: "Storage",
          value: payload.storage.kind
        }
      ]
    }
  ];
}

export function runtimeConfigItems(ops: RewriteAppUiStateService["ops"]): RecordCollectionItem[] {
  const payload = parseJsonDocument<GetRuntimeConfigResponse>(
    ops.runtimeConfigView
  );
  const config = payload?.runtimeConfig;
  if (!config) {
    return [];
  }

  return [
    {
      headline: config.storage.kind,
      subline: `port ${config.port}`,
      badges: [
        `schema ${config.storage.schemaVersion ?? "n/a"}`,
        `drain ${config.shutdownDrainDelayMs}ms`
      ],
      rows: [
        {
          label: "Location",
          value: config.storage.location ?? "in-memory"
        },
        {
          label: "Build Sha Present",
          value: config.environment.appBuildShaPresent ? "yes" : "no"
        },
        {
          label: "Build Timestamp Present",
          value: config.environment.appBuildTimestampPresent ? "yes" : "no"
        },
        {
          label: "Operator Auth Required",
          value: config.operatorAuthRequired ? "yes" : "no"
        },
        {
          label: "Participant Login Sink",
          value: `${config.participantLoginProtection.maxFailures} failures / ${config.participantLoginProtection.failureWindowMs}ms`
        },
        {
          label: "Login Password Required",
          value: config.participantLoginProtection.requirePassword ? "yes" : "no"
        },
        {
          label: "JSON Body Limit",
          value: `${config.maxJsonBodyBytes} bytes`
        },
        {
          label: "Source Package JSON Limit",
          value: `${config.maxSourcePackageJsonBodyBytes} bytes`
        },
        {
          label: "Participant Progress JSON Limit",
          value: `${config.maxParticipantProgressJsonBodyBytes} bytes`
        },
        {
          label: "HTTP Timeouts",
          value: `headers ${config.httpTimeouts.headersTimeoutMs}ms, request ${config.httpTimeouts.requestTimeoutMs}ms, keep-alive ${config.httpTimeouts.keepAliveTimeoutMs}ms`
        },
        {
          label: "Postgres Url Present",
          value: config.environment.firstSlicePostgresUrlPresent ? "yes" : "no"
        }
      ]
    }
  ];
}

export function processMetricsItems(ops: RewriteAppUiStateService["ops"]): RecordCollectionItem[] {
  const payload = parseJsonDocument<RuntimeMetricsPayload>(ops.runtimeMetricsView);
  if (!payload) {
    return [];
  }

  return [
    {
      headline: payload.runtime.lifecycle.phase,
      subline: `uptime ${payload.runtime.uptimeSeconds.toFixed(1)}s`,
      badges: [
        `${payload.runtime.activeRequests} active`,
        `${payload.runtime.completedRequests} completed`
      ],
      rows: [
        {
          label: "Total Requests",
          value: String(payload.runtime.totalRequests)
        },
        {
          label: "RSS Memory",
          value: formatMiB(payload.memory.rssBytes)
        },
        {
          label: "Heap Used",
          value: formatMiB(payload.memory.heapUsedBytes)
        },
        {
          label: "Heap Total",
          value: formatMiB(payload.memory.heapTotalBytes)
        }
      ]
    }
  ];
}

export function requestMethodItems(ops: RewriteAppUiStateService["ops"]): RecordCollectionItem[] {
  const payload = parseJsonDocument<RuntimeMetricsPayload>(ops.runtimeMetricsView);
  return mapCounterItems(
    payload?.requestCountsByMethod,
    "method",
    value => [`${value} request(s)`]
  );
}

export function requestRouteItems(ops: RewriteAppUiStateService["ops"]): RecordCollectionItem[] {
  const payload = parseJsonDocument<RuntimeMetricsPayload>(ops.runtimeMetricsView);
  if (!payload) {
    return [];
  }

  return Object.entries(payload.requestCountsByRoute)
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .map(([route, count]) => {
      const latency = payload.requestLatencyByRoute[route];
      const averageLatencyMs =
        latency && latency.count > 0 ? (latency.totalMs / latency.count).toFixed(1) : "n/a";
      return {
        headline: route,
        subline: `${count} request(s)`,
        badges: latency ? [`max ${latency.maxMs.toFixed(1)}ms`] : [],
        rows: [
          {
            label: "Average Latency",
            value: averageLatencyMs === "n/a" ? averageLatencyMs : `${averageLatencyMs}ms`
          },
          {
            label: "Samples",
            value: latency ? String(latency.count) : "0"
          }
        ]
      } satisfies RecordCollectionItem;
    });
}

export function routeLatencyBucketItems(ops: RewriteAppUiStateService["ops"]): RecordCollectionItem[] {
  const payload = parseJsonDocument<RuntimeMetricsPayload>(ops.runtimeMetricsView);
  if (!payload) {
    return [];
  }

  return Object.entries(payload.requestLatencyByRoute)
    .sort((left, right) => right[1].maxMs - left[1].maxMs || left[0].localeCompare(right[0]))
    .map(([route, latency]) => {
      const bucketSummary = Object.entries(latency.bucketCounts)
        .filter(([, count]) => count > 0)
        .slice(0, 4)
        .map(([bucket, count]) => `${bucket}ms:${count}`)
        .join(" · ");

      return {
        headline: route,
        subline: `${latency.count} sample(s)`,
        badges: [
          `avg ${(latency.totalMs / Math.max(latency.count, 1)).toFixed(1)}ms`,
          `max ${latency.maxMs.toFixed(1)}ms`
        ],
        rows: [
          {
            label: "Latency Buckets",
            value: bucketSummary || "none"
          },
          {
            label: "Total Time",
            value: `${latency.totalMs.toFixed(1)}ms`
          }
        ]
      } satisfies RecordCollectionItem;
    });
}

export function responseStatusItems(ops: RewriteAppUiStateService["ops"]): RecordCollectionItem[] {
  const payload = parseJsonDocument<RuntimeMetricsPayload>(ops.runtimeMetricsView);
  return mapCounterItems(
    payload?.responseCountsByStatusCode,
    "status",
    value => [`${value} response(s)`]
  );
}

export function errorCountItems(ops: RewriteAppUiStateService["ops"]): RecordCollectionItem[] {
  const payload = parseJsonDocument<RuntimeMetricsPayload>(ops.runtimeMetricsView);
  return mapCounterItems(payload?.errorCounts, "error", value => [
    value > 0 ? "attention" : "clear"
  ]);
}

export function operationalCards(ops: RewriteAppUiStateService["ops"]): SummaryCard[] {
  const health = parseJsonDocument(ops.runtimeHealthView);
  const metrics = parseJsonDocument(ops.runtimeMetricsView);

  const lifecycle = readStringValue(metrics, ["runtime", "lifecycle"]) ?? "unknown";
  const uptimeSeconds =
    readNumberValue(metrics, ["runtime", "uptimeSeconds"]) ?? null;
  const completedRequests =
    readNumberValue(metrics, ["runtime", "completedRequests"]) ?? 0;
  const totalRequests =
    readNumberValue(metrics, ["runtime", "totalRequests"]) ?? 0;
  const activeRequests =
    readNumberValue(metrics, ["runtime", "activeRequests"]) ?? 0;
  const rssBytes = readNumberValue(metrics, ["memory", "rssBytes"]) ?? 0;
  const buildCommit =
    readStringValue(health, ["manifest", "build", "commitSha"]) ?? "n/a";

  return [
    {
      label: "Readiness",
      headline: ops.readinessBadge,
      detail: `${ops.storageKind} schema ${ops.storageSchemaVersion}`
    },
    {
      label: "Lifecycle",
      headline: lifecycle,
      detail:
        uptimeSeconds == null
          ? `Build ${buildCommit}`
          : `${uptimeSeconds.toFixed(1)}s uptime · build ${buildCommit}`
    },
    {
      label: "Requests",
      headline: String(completedRequests),
      detail: `${activeRequests} active · ${totalRequests} total`
    },
    {
      label: "Memory",
      headline: formatMiB(rssBytes),
      detail: "Resident set size"
    }
  ];
}

function formatMiB(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

function mapCounterItems(
  counters: Record<string, number> | undefined,
  label: string,
  badgeFactory: (value: number) => string[]
): RecordCollectionItem[] {
  return Object.entries(counters ?? {})
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .map(([key, value]) => ({
      headline: key,
      subline: `${label} counter`,
      badges: badgeFactory(value),
      rows: [
        {
          label: "Count",
          value: String(value)
        }
      ]
    }));
}

function humanizeKey(value: string): string {
  return value
    .replace(/([A-Z])/g, " $1")
    .replace(/[_-]/g, " ")
    .replace(/^\w/, firstCharacter => firstCharacter.toUpperCase());
}

function capabilityGroupName(capability: string): string {
  if (capability.startsWith("admin_")) {
    return "Admin Control";
  }
  if (
    capability.startsWith("source_") ||
    capability.startsWith("import_") ||
    capability.startsWith("content_")
  ) {
    return "Content Release";
  }
  if (
    capability.startsWith("participant_") ||
    capability.startsWith("test_run_")
  ) {
    return "Participant Runtime";
  }
  if (capability.startsWith("workspace_") || capability.startsWith("tenant_")) {
    return "Workspace Setup";
  }
  if (capability.startsWith("study_") || capability.startsWith("monitor_")) {
    return "Monitoring";
  }
  if (
    capability.startsWith("response_") ||
    capability.startsWith("review_") ||
    capability.startsWith("log_") ||
    capability.startsWith("result_") ||
    capability.startsWith("detailed_")
  ) {
    return "Operator Reads";
  }
  if (capability.startsWith("system_") || capability.startsWith("frontend_")) {
    return "Runtime Surface";
  }
  return "Other";
}

function countRouteLeaves(value: unknown): number {
  if (typeof value === "string") {
    return 1;
  }
  if (!value || typeof value !== "object") {
    return 0;
  }
  return Object.values(value).reduce(
    (total, child) => total + countRouteLeaves(child),
    0
  );
}

function flattenRouteNames(value: unknown): string[] {
  if (!value || typeof value !== "object") {
    return [];
  }
  return Object.entries(value).flatMap(([key, child]) =>
    typeof child === "string" ? [key] : flattenRouteNames(child)
  );
}

export function stringifyValue(value: unknown): string {
  if (value == null) {
    return "null";
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  try {
    return JSON.stringify(value);
  } catch {
    return "[unserializable]";
  }
}
