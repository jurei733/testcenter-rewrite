import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import type {
  CompleteTestRunRequest,
  CompleteTestRunResponse,
  ResumeTestRunResponse,
  ReturnTestRunToStarterRequest,
  ReturnTestRunToStarterResponse,
  UnlockParticipantTestletRequest,
  UnlockParticipantTestletResponse
} from "@testcenter-rewrite-app/contracts";
import type {
  PrepareParticipantStarterExitRequest,
  PrepareParticipantStarterExitResponse
} from "@testcenter-rewrite-app/contracts/participant-starter-exit";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { sendError, sendJson } from "./responses.js";
import {
  completeRunPattern,
  prepareStarterExitPattern,
  resumeRunPattern,
  returnToStarterPattern,
  unlockTestletPattern
} from "./route-patterns.js";

type ParticipantCompletionRequest = HttpRequest & {
  services: { participantRuntime: Pick<FirstSliceServices["participantRuntime"],
    | "completeRun"
    | "getRuntimeState"
    | "prepareStarterExit"
    | "resumeRun"
    | "returnToStarter"
    | "unlockTestlet"
  > };
  readRequestJsonBody: <T>() => Promise<T>;
  readOptionalRequestJsonBody: <T>() => Promise<T | null>;
};

export async function handleParticipantCompletionHttp(input: ParticipantCompletionRequest): Promise<boolean> {
  const {
    request,
    response,
    pathname,
    services,
    readRequestJsonBody,
    readOptionalRequestJsonBody
  } = input;

  const resumeRunMatch = resumeRunPattern.exec(pathname);
  const unlockTestletMatch = unlockTestletPattern.exec(pathname);
  if (request.method === "POST" && unlockTestletMatch?.groups) {
    const testRunId = decodeRouteGroup(unlockTestletMatch.groups.testRunId);
    const testletKey = decodeRouteGroup(unlockTestletMatch.groups.testletKey);
    if (!testRunId || !testletKey) {
      sendError(
        response,
        400,
        "invalid_testlet_unlock_scope",
        "testRunId and testletKey are required."
      );
      return true;
    }
    const body = await readRequestJsonBody<UnlockParticipantTestletRequest>();
    const testRun = await services.participantRuntime.unlockTestlet({
      testRunId,
      testletKey,
      code: body.code
    });
    sendJson<UnlockParticipantTestletResponse>(response, 200, { testRun });
    return true;
  }

  if (request.method === "POST" && resumeRunMatch?.groups) {
    const testRunId = decodeRouteGroup(resumeRunMatch.groups.testRunId);
    if (!testRunId) {
      sendError(response, 400, "invalid_test_run_id", "testRunId is required.");
      return true;
    }

    const testRun = await services.participantRuntime.resumeRun({
      testRunId
    });
    sendJson<ResumeTestRunResponse>(response, 200, { testRun });
    return true;
  }

  const preparationMatch = prepareStarterExitPattern.exec(pathname);
  if (request.method === "POST" && preparationMatch?.groups) {
    const testRunId = decodeRouteGroup(preparationMatch.groups.testRunId);
    if (!testRunId) { sendError(response, 400, "invalid_test_run_id", "testRunId is required."); return true; }
    const body = await readOptionalRequestJsonBody<PrepareParticipantStarterExitRequest>();
    const prepared = await services.participantRuntime.prepareStarterExit({
      testRunId, currentUnitKey: body?.currentUnitKey ?? "",
      responseUnitKey: body?.responseUnitKey, unitResponse: body?.unitResponse,
      transientUnitResponses: body?.transientUnitResponses
    });
    sendJson<PrepareParticipantStarterExitResponse>(response, 200, prepared);
    return true;
  }

  const returnToStarterMatch = returnToStarterPattern.exec(pathname);
  if (request.method === "POST" && returnToStarterMatch?.groups) {
    const testRunId = decodeRouteGroup(
      returnToStarterMatch.groups.testRunId
    );
    if (!testRunId) {
      sendError(response, 400, "invalid_test_run_id", "testRunId is required.");
      return true;
    }

    const body =
      await readOptionalRequestJsonBody<ReturnTestRunToStarterRequest>();
    const testRun = await services.participantRuntime.returnToStarter({
      testRunId,
      expectedStatus: body?.expectedStatus,
      currentUnitKey: body?.currentUnitKey,
      responseUnitKey: body?.responseUnitKey,
      unitResponse: body?.unitResponse,
      transientUnitResponses: body?.transientUnitResponses,
      confirmTestletTimeLeave: body?.confirmTestletTimeLeave,
      confirmTestletLeaveLock: body?.confirmTestletLeaveLock
    });
    const runtimeState = await services.participantRuntime.getRuntimeState({
      participantSessionId: testRun.participantSessionId
    });
    sendJson<ReturnTestRunToStarterResponse>(response, 200, {
      testRun,
      runtimeState
    });
    return true;
  }

  const completeRunMatch = completeRunPattern.exec(pathname);
  if (request.method === "POST" && completeRunMatch?.groups) {
    const testRunId = decodeRouteGroup(completeRunMatch.groups.testRunId);
    if (!testRunId) {
      sendError(response, 400, "invalid_test_run_id", "testRunId is required.");
      return true;
    }

    const body =
      await readOptionalRequestJsonBody<CompleteTestRunRequest>();
    const testRun = await services.participantRuntime.completeRun({
      testRunId,
      responseTimestamp: body?.responseTimestamp,
      responseUnitKey: body?.responseUnitKey,
      unitResponse: body?.unitResponse,
      transientUnitResponses: body?.transientUnitResponses,
      confirmTestletTimeLeave: body?.confirmTestletTimeLeave,
      confirmTestletLeaveLock: body?.confirmTestletLeaveLock
    });
    sendJson<CompleteTestRunResponse>(response, 200, { testRun });
    return true;
  }
  return false;
}
