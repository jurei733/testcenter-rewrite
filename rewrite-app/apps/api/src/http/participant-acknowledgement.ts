import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { sendError, sendJson } from "./responses.js";
import { participantEventAcknowledgementPattern } from "./route-patterns.js";

type ParticipantAcknowledgementRequest = HttpRequest & {
  services: { participantRuntime: Pick<FirstSliceServices["participantRuntime"], "updateConnection"> };
  readRequestJsonBody: <T>() => Promise<T>;
};

export async function handleParticipantAcknowledgementHttp(input: ParticipantAcknowledgementRequest): Promise<boolean> {
  const { request, response, pathname, services, readRequestJsonBody } = input;

  const participantEventAcknowledgementMatch = participantEventAcknowledgementPattern.exec(pathname);
  if (request.method === "POST" && participantEventAcknowledgementMatch?.groups) {
    const participantSessionId = decodeRouteGroup(participantEventAcknowledgementMatch.groups.participantSessionId);
    const body = await readRequestJsonBody<{ testRunId?: unknown; connectionId?: unknown }>();
    if (!participantSessionId || typeof body?.testRunId !== "string" ||
        typeof body?.connectionId !== "string" || !/^[a-zA-Z0-9-]{16,80}$/.test(body.connectionId)) {
      sendError(response, 400, "participant_connection_acknowledgement_invalid", "A run and connection identifier are required.");
      return true;
    }
    const accepted = await services.participantRuntime.updateConnection({
      participantSessionId, testRunId: body.testRunId, connectionId: body.connectionId, action: "acknowledge"
    });
    if (!accepted) {
      sendError(response, 409, "participant_connection_expired", "The live connection is no longer available. Reconnect to renew it.");
      return true;
    }
    sendJson(response, 200, { acknowledged: true });
    return true;
  }
  return false;
}
