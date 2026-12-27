import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import type {
  ExecuteParticipantRunCommandRequest
} from "@testcenter-rewrite-app/contracts/participant-run-command";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { sendError, sendJson } from "./responses.js";
import {
  participantRunCommandAcknowledgementPattern,
  participantRunCommandApplicationPattern,
  participantRunCommandsPattern
} from "./route-patterns.js";

type ParticipantCommandsRequest = HttpRequest & {
  services: { participantRuntime: Pick<FirstSliceServices["participantRuntime"],
    | "acknowledgeCommand"
    | "executeCommand"
    | "listPendingCommands"
  > };
  readRequestJsonBody: <T>() => Promise<T>;
};

export async function handleParticipantCommandsHttp(input: ParticipantCommandsRequest): Promise<boolean> {
  const { request, response, pathname, url, services, readRequestJsonBody } = input;

  const participantRunCommandsMatch = participantRunCommandsPattern.exec(pathname);
  const participantRunCommandAcknowledgementMatch = participantRunCommandAcknowledgementPattern.exec(pathname);
  const participantRunCommandApplicationMatch = participantRunCommandApplicationPattern.exec(pathname);
  if (request.method === "GET" && participantRunCommandsMatch?.groups) {
    const participantSessionId = decodeRouteGroup(participantRunCommandsMatch.groups.participantSessionId);
    const testRunId = url.searchParams.get("testRunId");
    if (!participantSessionId?.trim() || !testRunId?.trim()) {
      sendError(response, 400, "participant_command_scope_required", "A participant session and selected Run are required.");
      return true;
    }
    const commands = await services.participantRuntime.listPendingCommands({ participantSessionId, testRunId });
    sendJson(response, 200, { commands });
    return true;
  }
  if (request.method === "PATCH" && participantRunCommandAcknowledgementMatch?.groups) {
    const participantSessionId = decodeRouteGroup(participantRunCommandAcknowledgementMatch.groups.participantSessionId);
    const commandId = decodeRouteGroup(participantRunCommandAcknowledgementMatch.groups.commandId);
    const body = await readRequestJsonBody<{ testRunId?: unknown }>();
    if (!participantSessionId?.trim() || !commandId?.trim() || typeof body?.testRunId !== "string" || !body.testRunId.trim()) {
      sendError(response, 400, "participant_command_scope_required", "A participant session, selected Run and command are required.");
      return true;
    }
    const command = await services.participantRuntime.acknowledgeCommand({ participantSessionId, commandId, testRunId: body.testRunId });
    sendJson(response, 200, { command });
    return true;
  }
  if (request.method === "POST" && participantRunCommandApplicationMatch?.groups) {
    const participantSessionId = decodeRouteGroup(participantRunCommandApplicationMatch.groups.participantSessionId);
    const commandId = decodeRouteGroup(participantRunCommandApplicationMatch.groups.commandId);
    const body = await readRequestJsonBody<{ testRunId?: unknown; controllerStatus?: unknown; controllerDispatch?: ExecuteParticipantRunCommandRequest["controllerDispatch"]; commandCompletion?: ExecuteParticipantRunCommandRequest["commandCompletion"]; terminationNoop?: unknown }>();
    if (!participantSessionId?.trim() || !commandId?.trim() || typeof body?.testRunId !== "string" || !body.testRunId.trim()) {
      sendError(response, 400, "participant_command_scope_required", "A participant session, selected Run and command are required.");
      return true;
    }
    if (body.controllerStatus !== undefined && typeof body.controllerStatus !== "string") {
      sendError(response, 400, "participant_command_controller_status_invalid", "The observed controller status is invalid.");
      return true;
    }
    if (body.terminationNoop !== undefined && body.terminationNoop !== true) {
      sendError(response, 400, "participant_command_controller_status_invalid", "The terminal early-return flag is invalid.");
      return true;
    }
    const application = await services.participantRuntime.executeCommand({ participantSessionId, commandId,
      testRunId: body.testRunId, controllerStatus: body.controllerStatus, controllerDispatch: body.controllerDispatch, terminationNoop: body.terminationNoop, commandCompletion: body.commandCompletion });
    sendJson(response, 200, { application });
    return true;
  }
  return false;
}
