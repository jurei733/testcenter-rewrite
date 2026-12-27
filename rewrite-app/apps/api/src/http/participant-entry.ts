import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import { productionApiRoutes } from "@testcenter-rewrite-app/contracts";
import type {
  ParticipantRuntimeStateResponse,
  ParticipantSignInRequest,
  ParticipantSignInResponse
} from "@testcenter-rewrite-app/contracts";
import type { RouteRuntime } from "../index.js";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { sendError, sendJson } from "./responses.js";
import { runtimeStatePattern } from "./route-patterns.js";

type ParticipantEntryRequest = HttpRequest & {
  services: Pick<FirstSliceServices, "participantAccess" | "participantRuntime">;
  runtime: RouteRuntime;
  readRequestJsonBody: <T>() => Promise<T>;
};

export async function handleParticipantEntryHttp(input: ParticipantEntryRequest): Promise<boolean> {
  const { request, response, pathname, services, runtime, readRequestJsonBody } = input;

  if (
    request.method === "POST" &&
    pathname === productionApiRoutes.participant.signIn
  ) {
    const body = await readRequestJsonBody<ParticipantSignInRequest>();
    const credentials = {
      tenantKey: body.tenantKey,
      workspaceKey: body.workspaceKey,
      loginKey: body.loginKey,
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
    const participantSession =
      await services.participantRuntime.signIn(credentials);
    const runtimeState = await services.participantRuntime.getRuntimeState({
      participantSessionId: participantSession.participantSessionId
    });
    const sessionToken = await services.participantAccess.issueCredential({
      participantSessionId: participantSession.participantSessionId
    });
    response.setHeader("cache-control", "private, no-store");
    sendJson<ParticipantSignInResponse>(response, 200, {
      sessionToken,
      participantSession,
      participantRosterEntry: runtimeState.participantRosterEntry,
      booklets: runtimeState.booklets
    });
    return true;
  }

  const runtimeStateMatch = runtimeStatePattern.exec(pathname);
  if (request.method === "GET" && runtimeStateMatch?.groups) {
    const participantSessionId = decodeRouteGroup(
      runtimeStateMatch.groups.participantSessionId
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

    const runtimeState = await services.participantRuntime.getRuntimeState({
      participantSessionId
    });
    sendJson<ParticipantRuntimeStateResponse>(response, 200, {
      runtimeState
    });
    return true;
  }
  return false;
}
