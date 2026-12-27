import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import type {
  SaveParticipantTestLogsRequest,
  SaveParticipantTestLogsResponse,
  SaveTestRunProgressRequest,
  SaveTestRunProgressResponse,
  SelectParticipantAdaptiveStateRequest,
  SelectParticipantAdaptiveStateResponse
} from "@testcenter-rewrite-app/contracts";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { sendError, sendJson } from "./responses.js";
import { saveProgressPattern, saveTestLogsPattern, selectAdaptiveStatePattern } from "./route-patterns.js";

type ParticipantProgressRequest = HttpRequest & {
  services: { participantRuntime: Pick<FirstSliceServices["participantRuntime"], "saveProgress" | "saveTestLogs" | "selectAdaptiveState"> };
  readRequestJsonBody: <T>() => Promise<T>;
  readParticipantProgressRequestJsonBody: <T>() => Promise<T>;
};

export async function handleParticipantProgressHttp(input: ParticipantProgressRequest): Promise<boolean> {
  const {
    request,
    response,
    pathname,
    services,
    readRequestJsonBody,
    readParticipantProgressRequestJsonBody
  } = input;

  const saveProgressMatch = saveProgressPattern.exec(pathname);
  if (request.method === "POST" && saveProgressMatch?.groups) {
    const testRunId = decodeRouteGroup(saveProgressMatch.groups.testRunId);
    if (!testRunId) {
      sendError(response, 400, "invalid_test_run_id", "testRunId is required.");
      return true;
    }

    const body =
      await readParticipantProgressRequestJsonBody<SaveTestRunProgressRequest>();
    const testRun = await services.participantRuntime.saveProgress({
      testRunId,
      deliveryId: body.deliveryId,
      responseTimestamp: body.responseTimestamp,
      responseOnly: body.responseOnly,
      currentUnitKey: body.currentUnitKey,
      responseUnitKey: body.responseUnitKey,
      transientUnitResponses: body.transientUnitResponses,
      status: body.status,
      unitResponse: body.unitResponse,
      confirmTestletTimeLeave: body.confirmTestletTimeLeave,
      confirmTestletLeaveLock: body.confirmTestletLeaveLock,
      logs: body.logs
    });
    sendJson<SaveTestRunProgressResponse>(response, 200, { testRun });
    return true;
  }

  const saveTestLogsMatch = saveTestLogsPattern.exec(pathname);
  if (request.method === "POST" && saveTestLogsMatch?.groups) {
    const testRunId = decodeRouteGroup(saveTestLogsMatch.groups.testRunId);
    if (!testRunId) {
      sendError(response, 400, "invalid_test_run_id", "testRunId is required.");
      return true;
    }

    const body = await readRequestJsonBody<SaveParticipantTestLogsRequest>();
    const savedCount = await services.participantRuntime.saveTestLogs({
      testRunId,
      deliveryId: body.deliveryId,
      logs: body.logs
    });
    sendJson<SaveParticipantTestLogsResponse>(response, 200, { savedCount });
    return true;
  }

  const selectAdaptiveStateMatch =
    selectAdaptiveStatePattern.exec(pathname);
  if (request.method === "POST" && selectAdaptiveStateMatch?.groups) {
    const testRunId = decodeRouteGroup(
      selectAdaptiveStateMatch.groups.testRunId
    );
    const stateKey = decodeRouteGroup(
      selectAdaptiveStateMatch.groups.stateKey
    );
    if (!testRunId) {
      sendError(response, 400, "invalid_test_run_id", "testRunId is required.");
      return true;
    }
    if (!stateKey) {
      sendError(response, 400, "participant_state_key_required", "stateKey is required.");
      return true;
    }
    const body =
      await readRequestJsonBody<SelectParticipantAdaptiveStateRequest>();
    const testRun = await services.participantRuntime.selectAdaptiveState({
      testRunId,
      stateKey,
      optionKey: body.optionKey
    });
    sendJson<SelectParticipantAdaptiveStateResponse>(response, 200, {
      testRun
    });
    return true;
  }
  return false;
}
