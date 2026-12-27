import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import { productionApiRoutes } from "@testcenter-rewrite-app/contracts";
import type {
  ParticipantLaunchRequest,
  ParticipantLaunchResponse,
  ResumeParticipantSessionRequest,
  ResumeParticipantSessionResponse
} from "@testcenter-rewrite-app/contracts";
import type { RouteRuntime } from "../index.js";
import { readBearerToken } from "./bearer-token.js";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { endResponse, securityHeaders, sendError, sendJson } from "./responses.js";
import { participantSignOutPattern, resumeSessionPattern } from "./route-patterns.js";

type ParticipantSessionsRequest = HttpRequest & {
  services: Pick<FirstSliceServices, "participantAccess" | "participantRuntime">;
  runtime: RouteRuntime;
  readRequestJsonBody: <T>() => Promise<T>;
  readOptionalRequestJsonBody: <T>() => Promise<T | null>;
};

export async function handleParticipantSessionsHttp(input: ParticipantSessionsRequest): Promise<boolean> {
  const {
    request,
    response,
    pathname,
    services,
    runtime,
    readRequestJsonBody,
    readOptionalRequestJsonBody
  } = input;

  if (
    request.method === "POST" &&
    pathname === productionApiRoutes.participant.launch
  ) {
    const body = await readRequestJsonBody<ParticipantLaunchRequest>();
    if (body.controllerLifecycle !== undefined && body.controllerLifecycle !== "browser-v1") {
      sendError(response, 400, "participant_controller_lifecycle_invalid", "Unsupported controller lifecycle.");
      return true;
    }
    if (
      body.participantSessionId !== undefined &&
      body.participantSessionId !== null
    ) {
      const participantSessionId = typeof body.participantSessionId === "string"
        ? body.participantSessionId.trim() : "";
      if (!participantSessionId) {
        sendError(response, 400, "participant_session_id_required", "participantSessionId is required.");
        return true;
      }
      await services.participantAccess.authorize({
        participantSessionId, sessionToken: readBearerToken(request) ?? ""
      });
      const testRun = await services.participantRuntime.launch({
        participantSessionId: body.participantSessionId,
        bookletKey: body.bookletKey,
        controllerLifecycle: body.controllerLifecycle
      });
      const runtimeState = await services.participantRuntime.getRuntimeState({
        participantSessionId: testRun.participantSessionId
      });
      sendJson<ParticipantLaunchResponse>(response, 200, {
        participantSession: runtimeState.participantSession,
        participantRosterEntry: runtimeState.participantRosterEntry,
        booklets: runtimeState.booklets,
        testRun
      });
      return true;
    }

    const credentials = {
      tenantKey: body.tenantKey ?? undefined,
      workspaceKey: body.workspaceKey ?? "",
      loginKey: body.loginKey ?? "",
      groupKey: body.groupKey,
      password: body.password,
      participantCode: body.participantCode
    };
    await runtime.proofOfWork.verify(
      "participant",
      credentials,
      body.proofOfWork?.participant
    );
    await runtime.proofOfWork.verify(
      "second_code",
      credentials,
      body.proofOfWork?.second_code
    );
    const participantSession = await services.participantRuntime.signIn({
      ...credentials
    });
    const testRun = await services.participantRuntime.resumeSession({
      participantSessionId: participantSession.participantSessionId,
      bookletKey: body.bookletKey,
      controllerLifecycle: body.controllerLifecycle
    });
    const runtimeState = await services.participantRuntime.getRuntimeState({
      participantSessionId: testRun.participantSessionId
    });
    const sessionToken = await services.participantAccess.issueCredential({
      participantSessionId: participantSession.participantSessionId
    });
    response.setHeader("cache-control", "private, no-store");
    sendJson<ParticipantLaunchResponse>(response, 200, {
      sessionToken,
      participantSession: runtimeState.participantSession,
      participantRosterEntry: runtimeState.participantRosterEntry,
      booklets: runtimeState.booklets,
      testRun
    });
    return true;
  }

  const resumeSessionMatch = resumeSessionPattern.exec(pathname);
  const participantSignOutMatch = participantSignOutPattern.exec(pathname);
  if (request.method === "DELETE" && participantSignOutMatch?.groups) {
    const participantSessionId = decodeRouteGroup(participantSignOutMatch.groups.participantSessionId);
    if (!participantSessionId) {
      sendError(response, 400, "invalid_participant_session_id", "participantSessionId is required.");
      return true;
    }
    await services.participantAccess.revoke({
      participantSessionId, sessionToken: readBearerToken(request) ?? ""
    });
    response.writeHead(205, { ...securityHeaders, "cache-control": "private, no-store", "content-length": "0" });
    endResponse(response);
    return true;
  }
  if (request.method === "POST" && resumeSessionMatch?.groups) {
    const participantSessionId = decodeRouteGroup(
      resumeSessionMatch.groups.participantSessionId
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

    const body =
      await readOptionalRequestJsonBody<ResumeParticipantSessionRequest>();
    const testRun = await services.participantRuntime.resumeSession({
      participantSessionId,
      bookletKey: body?.bookletKey,
      controllerLifecycle: body?.controllerLifecycle
    });
    sendJson<ResumeParticipantSessionResponse>(response, 200, { testRun });
    return true;
  }
  return false;
}
