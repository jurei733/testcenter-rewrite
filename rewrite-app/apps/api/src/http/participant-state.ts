import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import type { ParticipantCurrentRunStateResponse } from "@testcenter-rewrite-app/contracts";
import type {
  ParticipantDebugStateRequest,
  ParticipantDebugStateResponse
} from "@testcenter-rewrite-app/contracts/participant-debug";
import type {
  ParticipantCommandCompletionRequest,
  ParticipantControllerContext,
  ParticipantControllerTimerInterruptionRequest,
  ParticipantNativeCommandRequest,
  ParticipantNativeCommandResponse
} from "@testcenter-rewrite-app/contracts/participant-native-command";
import type { RouteBodyReaders, RouteRuntime } from "../index.js";
import { readBearerToken } from "./bearer-token.js";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { sendError, sendJson } from "./responses.js";
import {
  participantCommandCompletionPattern,
  participantControllerContextPattern,
  participantControllerTimerInterruptionPattern,
  participantDebugStatePattern,
  participantNativeCommandPattern
} from "./route-patterns.js";

type ParticipantStateRequest = HttpRequest & {
  services: Pick<FirstSliceServices, "participantAccess" | "participantRuntime">;
  runtime: RouteRuntime;
  currentRunStateMatch: RegExpExecArray | null;
  readJsonBody: RouteBodyReaders["readJsonBody"];
};

export async function handleParticipantStateHttp(input: ParticipantStateRequest): Promise<boolean> {
  const {
    request,
    response,
    pathname,
    url,
    services,
    runtime,
    currentRunStateMatch,
    readJsonBody
  } = input;

  const participantControllerContextMatch = participantControllerContextPattern.exec(pathname);
  if (request.method === "GET" && participantControllerContextMatch?.groups) {
    const participantSessionId = decodeRouteGroup(participantControllerContextMatch.groups.participantSessionId);
    if (!participantSessionId) { sendError(response, 400, "participant_session_invalid", "A participant session is required."); return true; }
    const controllerContext = await services.participantRuntime.getControllerContext({ participantSessionId,
      testRunId: url.searchParams.get("testRunId") ?? undefined });
    response.setHeader("cache-control", "private, no-store");
    sendJson<{ controllerContext: ParticipantControllerContext }>(response, 200, { controllerContext });
    return true;
  }
  const participantControllerTimerInterruptionMatch = participantControllerTimerInterruptionPattern.exec(pathname);
  if (request.method === "POST" && participantControllerTimerInterruptionMatch?.groups) {
    const participantSessionId = decodeRouteGroup(participantControllerTimerInterruptionMatch.groups.participantSessionId);
    const body = await readJsonBody<ParticipantControllerTimerInterruptionRequest>(request, runtime.config.maxJsonBodyBytes);
    if (!participantSessionId || !body || typeof body !== "object" || Array.isArray(body)) {
      sendError(response, 400, "participant_controller_timer_interruption_invalid", "An explicit participant session and timer interruption are required.");
      return true;
    }
    const interruption = await services.participantRuntime.interruptControllerTimer({ ...body, participantSessionId });
    sendJson(response, 200, { interruption });
    return true;
  }
  const participantCommandCompletionMatch = participantCommandCompletionPattern.exec(pathname);
  if (request.method === "POST" && participantCommandCompletionMatch?.groups) {
    const participantSessionId = decodeRouteGroup(participantCommandCompletionMatch.groups.participantSessionId);
    const body = await readJsonBody<ParticipantCommandCompletionRequest>(request, runtime.config.maxJsonBodyBytes + 4096);
    if (!participantSessionId || !body || typeof body !== "object" || Array.isArray(body)) {
      sendError(response, 400, "participant_command_completion_invalid", "A scoped completion is required."); return true;
    }
    const completion = await services.participantRuntime.completeCommand({ ...body, participantSessionId });
    sendJson(response, 200, { completion }); return true;
  }
  const participantNativeCommandMatch = participantNativeCommandPattern.exec(pathname);
  if (request.method === "POST" && participantNativeCommandMatch?.groups) {
    const participantSessionId = decodeRouteGroup(participantNativeCommandMatch.groups.participantSessionId);
    const body = await readJsonBody<ParticipantNativeCommandRequest>(request, runtime.config.maxJsonBodyBytes);
    if (!participantSessionId || !body || typeof body !== "object" || Array.isArray(body) || typeof body.testRunId !== "string" || !body.testRunId.trim()) {
      sendError(response, 400, "participant_native_command_invalid", "An explicit participant session, selected Run and command are required.");
      return true;
    }
    const application = await services.participantRuntime.executeNativeCommand({ participantSessionId, testRunId: body.testRunId,
      contentReleaseId: body.contentReleaseId, bookletKey: body.bookletKey,
      deliveryId: body.deliveryId, keyword: body.keyword, arguments: body.arguments, controllerStatus: body.controllerStatus, timeStamp: body.timeStamp,
      controllerDispatch: body.controllerDispatch, terminationNoop: body.terminationNoop, commandCompletion: body.commandCompletion });
    sendJson<ParticipantNativeCommandResponse>(response, 200, { application });
    return true;
  }
  const participantDebugStateMatch = participantDebugStatePattern.exec(pathname);
  if ((request.method === "GET" || request.method === "POST") && participantDebugStateMatch?.groups) {
    const participantSessionId = decodeRouteGroup(participantDebugStateMatch.groups.participantSessionId);
    const testRunId = url.searchParams.get("testRunId");
    if (!participantSessionId || !testRunId?.trim()) {
      sendError(response, 400, "participant_debug_scope_required", "An explicit participant session and selected Run are required.");
      return true;
    }
    const body = request.method === "POST" ? await readJsonBody<ParticipantDebugStateRequest>(request, runtime.config.maxJsonBodyBytes) : {};
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      sendError(response, 400, "participant_debug_request_invalid", "A debug request must be an object.");
      return true;
    }
    const debugState = await services.participantRuntime.getDebugState({ participantSessionId, testRunId,
      unitResponses: body.unitResponses, conditionXml: body.conditionXml });
    sendJson<ParticipantDebugStateResponse>(response, 200, { debugState });
    return true;
  }
  if (request.method === "GET" && currentRunStateMatch?.groups) {
    const participantSessionId = decodeRouteGroup(
      currentRunStateMatch.groups.participantSessionId
    );
    if (!participantSessionId) {
      sendError(
        response,
        400,
        "invalid_participant_session_id",
        "participantSessionId is required."
      );
      return true;
    }

    const currentRunState = await services.participantRuntime.getCurrentRunState({
      participantSessionId,
      testRunId: url.searchParams.get("testRunId") ?? undefined,
      includeBookletAssets:
        url.searchParams.get("includeBookletAssets") === "true"
    });
    await services.participantRuntime.updateConnection({
      participantSessionId, testRunId: currentRunState.testRun.testRunId, action: "poll"
    });
    if (currentRunState.resourceBasePath) {
      const resourceToken = await services.participantAccess.issueResourceCredential({
        participantSessionId, sessionToken: readBearerToken(request) ?? ""
      });
      currentRunState.resourceBasePath += `/.access/${resourceToken}`;
    }
    sendJson<ParticipantCurrentRunStateResponse>(response, 200, {
      currentRunState
    });
    return true;
  }
  return false;
}
