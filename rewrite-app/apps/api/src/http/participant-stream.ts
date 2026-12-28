import { canStreamParticipantRun } from "@testcenter-rewrite-app/application";
import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import { PARTICIPANT_EVENT_STREAM_SCHEMA_VERSION } from "@testcenter-rewrite-app/contracts";
import type {
  ParticipantCurrentRunStateResponse,
  ParticipantEventStreamEvent
} from "@testcenter-rewrite-app/contracts";
import { createHash, randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createRequestLifecycle } from "../request-lifecycle.js";
import { securityHeaders, sendError } from "./responses.js";

const PARTICIPANT_EVENT_STREAM_POLL_INTERVAL_MS = 1_000;

const PARTICIPANT_EVENT_STREAM_HEARTBEAT_INTERVAL_MS = 15_000;

const participantCurrentStateRevision = (
  currentRunState: ParticipantCurrentRunStateResponse["currentRunState"],
  commands: Awaited<ReturnType<FirstSliceServices["participantRuntime"]["listPendingCommands"]>> = []
): string =>
  createHash("sha256")
    .update(
      JSON.stringify({ testRun: currentRunState.testRun, commands }, (key, value) =>
        key === "remainingSeconds" ? undefined : value
      )
    )
    .digest("hex");

const writeParticipantEvent = (
  response: ServerResponse,
  event: ParticipantEventStreamEvent
): void => {
  response.write(`id: ${event.sequence}\n`);
  response.write(`event: ${event.eventType}\n`);
  response.write(`data: ${JSON.stringify(event)}\n\n`);
};

export const streamParticipantEvents = async (input: {
  request: IncomingMessage;
  requestLifecycle: ReturnType<typeof createRequestLifecycle>;
  response: ServerResponse;
  participantRuntime: FirstSliceServices["participantRuntime"];
  participantSessionId: string;
  testRunId?: string;
  validateAccess: () => Promise<unknown>;
}): Promise<void> => {
  await input.validateAccess();
  const initialState = await input.participantRuntime.getCurrentRunState({
    participantSessionId: input.participantSessionId,
    testRunId: input.testRunId
  });
  let testRunId = initialState.testRun.testRunId;
  let commands = await input.participantRuntime.listPendingCommands({
    participantSessionId: input.participantSessionId, testRunId
  });
  const connectionId = randomUUID();
  const register = () => input.participantRuntime.updateConnection({
    participantSessionId: input.participantSessionId, testRunId, action: "open", connectionId
  });
  if (!canStreamParticipantRun(initialState.testRun, initialState.participantSession) || !await register()) {
    sendError(input.response, 409, "participant_connection_unavailable",
      "A live connection is unavailable for this run. Refresh the participant state.");
    return;
  }
  let revision = participantCurrentStateRevision(initialState, commands);
  let sequence = 0;
  let lastEventAt = Date.now();
  let polling = false;
  let closed = false;
  let pollHandle: NodeJS.Timeout | null = null;

  const stop = input.requestLifecycle.wrap(async (): Promise<void> => {
    if (closed) {
      return;
    }
    closed = true;
    if (pollHandle) {
      clearInterval(pollHandle);
      pollHandle = null;
    }
    await input.participantRuntime.updateConnection({
      participantSessionId: input.participantSessionId, testRunId, action: "close", connectionId
    }).catch(() => undefined);
  });
  const publish = (
    eventType: ParticipantEventStreamEvent["eventType"]
  ): void => {
    sequence += 1;
    lastEventAt = Date.now();
    writeParticipantEvent(input.response, {
      schemaVersion: PARTICIPANT_EVENT_STREAM_SCHEMA_VERSION,
      eventType,
      sequence,
      participantSessionId: input.participantSessionId,
      testRunId,
      emittedAt: new Date(lastEventAt).toISOString(),
      revision,
      connectionId,
      commands
    });
  };

  if (input.response.destroyed || input.response.writableEnded || input.request.aborted) {
    await stop();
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
    await input.validateAccess()
      .then(() => input.participantRuntime.getCurrentRunState({
        participantSessionId: input.participantSessionId,
        testRunId: input.testRunId
      }))
      .then(async currentState => {
        if (closed) {
          return;
        }
        if (!canStreamParticipantRun(currentState.testRun, currentState.participantSession)) {
          stop();
          if (!input.response.writableEnded) input.response.end();
          return;
        }
        commands = await input.participantRuntime.listPendingCommands({
          participantSessionId: input.participantSessionId, testRunId: currentState.testRun.testRunId
        });
        if (closed) return;
        const nextRevision = participantCurrentStateRevision(currentState, commands);
        if (nextRevision !== revision) {
          if (testRunId !== currentState.testRun.testRunId) {
            await input.participantRuntime.updateConnection({
              participantSessionId: input.participantSessionId, testRunId, action: "close", connectionId
            });
            testRunId = currentState.testRun.testRunId;
            if (!await register()) throw new Error("Participant live run is no longer available.");
            if (closed) {
              await input.participantRuntime.updateConnection({
                participantSessionId: input.participantSessionId, testRunId, action: "close", connectionId
              });
              return;
            }
          }
          testRunId = currentState.testRun.testRunId;
          revision = nextRevision;
          publish("change");
          return;
        }
        if (
          Date.now() - lastEventAt >=
          PARTICIPANT_EVENT_STREAM_HEARTBEAT_INTERVAL_MS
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
  }), PARTICIPANT_EVENT_STREAM_POLL_INTERVAL_MS);
  pollHandle.unref();
};
