import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import type {
  GetStudyMonitorBookletResponse,
  GetStudyMonitorGroupResponse,
  GetStudyMonitorParticipantMatrixResponse,
  GetStudyMonitorParticipantResponse,
  GetStudyMonitorRunResponse,
  GetStudyMonitorSummaryResponse,
  GetStudyMonitorUnitResponse
} from "@testcenter-rewrite-app/contracts";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { sendError, sendJson } from "./responses.js";
import { parseStudyMonitorParticipantMatrixQuery } from "./study-query.js";

type StudyMonitorRequest = HttpRequest & {
  services: { workspaceAdminRead: Pick<FirstSliceServices["workspaceAdminRead"],
    | "getStudyMonitorBookletDetail"
    | "getStudyMonitorGroupDetail"
    | "getStudyMonitorParticipantDetail"
    | "getStudyMonitorParticipantMatrix"
    | "getStudyMonitorRunDetail"
    | "getStudyMonitorSummary"
    | "getStudyMonitorUnitDetail"
  > };
  studyMonitorSummaryMatch: RegExpExecArray | null;
  studyMonitorParticipantMatrixMatch: RegExpExecArray | null;
  studyMonitorParticipantMatch: RegExpExecArray | null;
  studyMonitorGroupMatch: RegExpExecArray | null;
  studyMonitorBookletMatch: RegExpExecArray | null;
  studyMonitorUnitMatch: RegExpExecArray | null;
  studyMonitorRunMatch: RegExpExecArray | null;
};

export async function handleStudyMonitorHttp(input: StudyMonitorRequest): Promise<boolean> {
  const {
    request,
    response,
    url,
    services,
    studyMonitorSummaryMatch,
    studyMonitorParticipantMatrixMatch,
    studyMonitorParticipantMatch,
    studyMonitorGroupMatch,
    studyMonitorBookletMatch,
    studyMonitorUnitMatch,
    studyMonitorRunMatch
  } = input;

  if (request.method === "GET" && studyMonitorSummaryMatch?.groups) {
    const tenantKey = decodeRouteGroup(
      studyMonitorSummaryMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      studyMonitorSummaryMatch.groups.workspaceKey
    );
    if (!tenantKey || !workspaceKey) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey and workspaceKey are required."
      );
      return true;
    }

    const studyMonitorSummary =
      await services.workspaceAdminRead.getStudyMonitorSummary({
        tenantKey,
        workspaceKey
      });
    sendJson<GetStudyMonitorSummaryResponse>(response, 200, {
      studyMonitorSummary
    });
    return true;
  }

  if (
    request.method === "GET" &&
    studyMonitorParticipantMatrixMatch?.groups
  ) {
    const tenantKey = decodeRouteGroup(
      studyMonitorParticipantMatrixMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      studyMonitorParticipantMatrixMatch.groups.workspaceKey
    );
    if (!tenantKey || !workspaceKey) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey and workspaceKey are required."
      );
      return true;
    }
    const matrixQuery = parseStudyMonitorParticipantMatrixQuery(
      url,
      response
    );
    if (!matrixQuery) {
      return true;
    }

    const studyMonitorParticipantMatrix =
      await services.workspaceAdminRead.getStudyMonitorParticipantMatrix({
        tenantKey,
        workspaceKey,
        ...matrixQuery
      });
    sendJson<GetStudyMonitorParticipantMatrixResponse>(response, 200, {
      studyMonitorParticipantMatrix
    });
    return true;
  }

  if (request.method === "GET" && studyMonitorParticipantMatch?.groups) {
    const tenantKey = decodeRouteGroup(
      studyMonitorParticipantMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      studyMonitorParticipantMatch.groups.workspaceKey
    );
    const loginKey = decodeRouteGroup(
      studyMonitorParticipantMatch.groups.loginKey
    );
    if (!tenantKey || !workspaceKey || !loginKey) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey, workspaceKey, and loginKey are required."
      );
      return true;
    }

    const studyMonitorParticipant =
      await services.workspaceAdminRead.getStudyMonitorParticipantDetail({
        tenantKey,
        workspaceKey,
        loginKey
      });
    sendJson<GetStudyMonitorParticipantResponse>(response, 200, {
      studyMonitorParticipant
    });
    return true;
  }

  if (request.method === "GET" && studyMonitorGroupMatch?.groups) {
    const tenantKey = decodeRouteGroup(studyMonitorGroupMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      studyMonitorGroupMatch.groups.workspaceKey
    );
    const groupKey = decodeRouteGroup(studyMonitorGroupMatch.groups.groupKey);
    if (!tenantKey || !workspaceKey || !groupKey) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey, workspaceKey, and groupKey are required."
      );
      return true;
    }

    const studyMonitorGroup =
      await services.workspaceAdminRead.getStudyMonitorGroupDetail({
        tenantKey,
        workspaceKey,
        groupKey
      });
    sendJson<GetStudyMonitorGroupResponse>(response, 200, {
      studyMonitorGroup
    });
    return true;
  }

  if (request.method === "GET" && studyMonitorBookletMatch?.groups) {
    const tenantKey = decodeRouteGroup(
      studyMonitorBookletMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      studyMonitorBookletMatch.groups.workspaceKey
    );
    const bookletKey = decodeRouteGroup(
      studyMonitorBookletMatch.groups.bookletKey
    );
    if (!tenantKey || !workspaceKey || !bookletKey) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey, workspaceKey, and bookletKey are required."
      );
      return true;
    }

    const studyMonitorBooklet =
      await services.workspaceAdminRead.getStudyMonitorBookletDetail({
        tenantKey,
        workspaceKey,
        bookletKey
      });
    sendJson<GetStudyMonitorBookletResponse>(response, 200, {
      studyMonitorBooklet
    });
    return true;
  }

  if (request.method === "GET" && studyMonitorUnitMatch?.groups) {
    const tenantKey = decodeRouteGroup(studyMonitorUnitMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      studyMonitorUnitMatch.groups.workspaceKey
    );
    const unitKey = decodeRouteGroup(studyMonitorUnitMatch.groups.unitKey);
    if (!tenantKey || !workspaceKey || !unitKey) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey, workspaceKey, and unitKey are required."
      );
      return true;
    }

    const studyMonitorUnit =
      await services.workspaceAdminRead.getStudyMonitorUnitDetail({
        tenantKey,
        workspaceKey,
        unitKey
      });
    sendJson<GetStudyMonitorUnitResponse>(response, 200, {
      studyMonitorUnit
    });
    return true;
  }

  if (request.method === "GET" && studyMonitorRunMatch?.groups) {
    const tenantKey = decodeRouteGroup(studyMonitorRunMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      studyMonitorRunMatch.groups.workspaceKey
    );
    const testRunId = decodeRouteGroup(
      studyMonitorRunMatch.groups.testRunId
    );
    if (!tenantKey || !workspaceKey || !testRunId) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey, workspaceKey, and testRunId are required."
      );
      return true;
    }

    const studyMonitorRun =
      await services.workspaceAdminRead.getStudyMonitorRunDetail({
        tenantKey,
        workspaceKey,
        testRunId
      });
    sendJson<GetStudyMonitorRunResponse>(response, 200, {
      studyMonitorRun
    });
    return true;
  }
  return false;
}
