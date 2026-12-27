import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import type { RouteRuntime } from "../index.js";
import { readBearerToken } from "./bearer-token.js";
import { streamParticipantEvents } from "./participant-stream.js";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { sendError } from "./responses.js";
import { participantEventStreamPattern } from "./route-patterns.js";

type ParticipantEventsRequest = HttpRequest & {
  services: Pick<FirstSliceServices, "participantAccess" | "participantRuntime">;
  runtime: RouteRuntime;
};

export async function handleParticipantEventsHttp(input: ParticipantEventsRequest): Promise<boolean> {
  const { request, response, pathname, url, services, runtime } = input;

  const participantEventStreamMatch =
    participantEventStreamPattern.exec(pathname);
  if (request.method === "GET" && participantEventStreamMatch?.groups) {
    const participantSessionId = decodeRouteGroup(
      participantEventStreamMatch.groups.participantSessionId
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

    await streamParticipantEvents({
      request,
      response,
      requestLifecycle: runtime.requestLifecycle,
      participantRuntime: services.participantRuntime,
      participantSessionId,
      testRunId: url.searchParams.get("testRunId") ?? undefined,
      validateAccess: () => services.participantAccess.authorize({
        participantSessionId, sessionToken: readBearerToken(request) ?? ""
      })
    });
    return true;
  }
  return false;
}
