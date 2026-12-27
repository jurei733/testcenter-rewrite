import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import { MONITOR_EVENT_STREAM_SCHEMA_VERSION } from "@testcenter-rewrite-app/contracts";
import type { MonitorEventStreamEvent } from "@testcenter-rewrite-app/contracts";
import { createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createRequestLifecycle } from "../request-lifecycle.js";
import { securityHeaders } from "./responses.js";

const MONITOR_EVENT_STREAM_POLL_INTERVAL_MS = 1_000;

const MONITOR_EVENT_STREAM_HEARTBEAT_INTERVAL_MS = 15_000;

const monitorOpenRunsRevision = (items: unknown[]): string =>
  createHash("sha256")
    .update(
      JSON.stringify(items, (key, value) =>
        key === "remainingSeconds" ? undefined : value
      )
    )
    .digest("hex");

const writeMonitorEvent = (
  response: ServerResponse,
  event: MonitorEventStreamEvent
): void => {
  response.write(`id: ${event.sequence}\n`);
  response.write(`event: ${event.eventType}\n`);
  response.write(`data: ${JSON.stringify(event)}\n\n`);
};

export const streamMonitorEvents = async (input: {
  request: IncomingMessage;
  requestLifecycle: ReturnType<typeof createRequestLifecycle>;
  response: ServerResponse;
  monitorRead: FirstSliceServices["monitorRead"];
  tenantKey: string;
  workspaceKey: string;
  groupKeys?: string[];
  validateAccess?: () => Promise<void>;
}): Promise<void> => {
  await input.validateAccess?.();
  const initialItems = await input.monitorRead.listOpenRuns({
    tenantKey: input.tenantKey,
    workspaceKey: input.workspaceKey,
    groupKeys: input.groupKeys,
    limit: 500
  });
  let revision = monitorOpenRunsRevision(initialItems);
  let openRunCount = initialItems.length;
  let sequence = 0;
  let lastEventAt = Date.now();
  let polling = false;
  let closed = false;
  let pollHandle: NodeJS.Timeout | null = null;

  const stop = (): void => {
    if (closed) {
      return;
    }
    closed = true;
    if (pollHandle) {
      clearInterval(pollHandle);
      pollHandle = null;
    }
  };
  const publish = (
    eventType: MonitorEventStreamEvent["eventType"]
  ): void => {
    sequence += 1;
    lastEventAt = Date.now();
    writeMonitorEvent(input.response, {
      schemaVersion: MONITOR_EVENT_STREAM_SCHEMA_VERSION,
      eventType,
      sequence,
      tenantKey: input.tenantKey,
      workspaceKey: input.workspaceKey,
      emittedAt: new Date(lastEventAt).toISOString(),
      revision,
      openRunCount
    });
  };

  if (input.response.destroyed || input.response.writableEnded || input.request.aborted) {
    stop();
    return;
  }
  input.request.once("close", stop);
  input.response.once("close", stop);
  input.response.writeHead(200, {
    ...securityHeaders,
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive",
    "x-accel-buffering": "no"
  });
  input.response.flushHeaders();
  input.response.write("retry: 3000\n\n");
  publish("snapshot");

  pollHandle = setInterval(input.requestLifecycle.wrap(async () => {
    if (closed || polling) {
      return;
    }
    polling = true;
    await (async () => {
      await input.validateAccess?.();
      return input.monitorRead.listOpenRuns({
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        groupKeys: input.groupKeys,
        limit: 500
      });
    })()
      .then(items => {
        if (closed) {
          return;
        }
        const nextRevision = monitorOpenRunsRevision(items);
        if (nextRevision !== revision) {
          revision = nextRevision;
          openRunCount = items.length;
          publish("change");
          return;
        }
        if (
          Date.now() - lastEventAt >=
          MONITOR_EVENT_STREAM_HEARTBEAT_INTERVAL_MS
        ) {
          publish("heartbeat");
        }
      })
      .catch(() => {
        stop();
        if (!input.response.writableEnded) {
          input.response.end();
        }
      })
      .finally(() => {
        polling = false;
      });
  }), MONITOR_EVENT_STREAM_POLL_INTERVAL_MS);
  pollHandle.unref();
};
