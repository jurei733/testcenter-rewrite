import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import { getMonitorGroupKeys } from "./monitor-access.js";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { sendCsv, sendError } from "./responses.js";
import { parseMonitorOpenRunsQuery, parseStudyMonitorParticipantMatrixQuery } from "./study-query.js";

type StudyExportsRequest = HttpRequest & {
  services: Pick<FirstSliceServices, "monitorRead" | "workspaceAdminRead">;
  participantRosterCsvExportMatch: RegExpExecArray | null;
  studyMonitorCsvExportMatch: RegExpExecArray | null;
  studyMonitorParticipantMatrixCsvExportMatch: RegExpExecArray | null;
  studyMonitorRunCsvExportMatch: RegExpExecArray | null;
  openRunsCsvExportMatch: RegExpExecArray | null;
};

export async function handleStudyExportsHttp(input: StudyExportsRequest): Promise<boolean> {
  const {
    request,
    response,
    url,
    services,
    participantRosterCsvExportMatch,
    studyMonitorCsvExportMatch,
    studyMonitorParticipantMatrixCsvExportMatch,
    studyMonitorRunCsvExportMatch,
    openRunsCsvExportMatch
  } = input;

  if (request.method === "GET" && studyMonitorCsvExportMatch?.groups) {
    const tenantKey = decodeRouteGroup(
      studyMonitorCsvExportMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      studyMonitorCsvExportMatch.groups.workspaceKey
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

    const csv = await services.workspaceAdminRead.exportStudyMonitorCsv({
      tenantKey,
      workspaceKey
    });
    sendCsv(response, 200, `${workspaceKey}-study-monitor.csv`, csv);
    return true;
  }

  if (
    request.method === "GET" &&
    studyMonitorParticipantMatrixCsvExportMatch?.groups
  ) {
    const tenantKey = decodeRouteGroup(
      studyMonitorParticipantMatrixCsvExportMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      studyMonitorParticipantMatrixCsvExportMatch.groups.workspaceKey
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

    const csv =
      await services.workspaceAdminRead.exportStudyMonitorParticipantMatrixCsv(
        {
          tenantKey,
          workspaceKey,
          ...matrixQuery
        }
      );
    sendCsv(
      response,
      200,
      `${workspaceKey}-study-monitor-participants.csv`,
      csv
    );
    return true;
  }

  if (request.method === "GET" && studyMonitorRunCsvExportMatch?.groups) {
    const tenantKey = decodeRouteGroup(
      studyMonitorRunCsvExportMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      studyMonitorRunCsvExportMatch.groups.workspaceKey
    );
    const testRunId = decodeRouteGroup(
      studyMonitorRunCsvExportMatch.groups.testRunId
    );
    if (!tenantKey || !workspaceKey || !testRunId) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey, workspaceKey and testRunId are required."
      );
      return true;
    }

    const csv = await services.workspaceAdminRead.exportStudyMonitorRunCsv({
      tenantKey,
      workspaceKey,
      testRunId
    });
    sendCsv(
      response,
      200,
      `${workspaceKey}-study-monitor-run-${testRunId}.csv`,
      csv
    );
    return true;
  }

  if (request.method === "GET" && openRunsCsvExportMatch?.groups) {
    const tenantKey = decodeRouteGroup(
      openRunsCsvExportMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      openRunsCsvExportMatch.groups.workspaceKey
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

    const query = parseMonitorOpenRunsQuery(url, response);
    if (!query) {
      return true;
    }

    const groupKeys = getMonitorGroupKeys(request);
    if (query.groupKey && groupKeys && !groupKeys.includes(query.groupKey)) {
      sendError(
        response,
        403,
        "monitor_group_access_required",
        "The monitor session does not have access to the requested group."
      );
      return true;
    }

    const csv = await services.monitorRead.exportOpenRunsCsv({
      tenantKey,
      workspaceKey,
      groupKeys,
      ...query
    });
    sendCsv(response, 200, `${workspaceKey}-open-runs.csv`, csv);
    return true;
  }

  if (request.method === "GET" && participantRosterCsvExportMatch?.groups) {
    const tenantKey = decodeRouteGroup(
      participantRosterCsvExportMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      participantRosterCsvExportMatch.groups.workspaceKey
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

    const csv = await services.workspaceAdminRead.exportParticipantRosterCsv({
      tenantKey,
      workspaceKey
    });
    sendCsv(response, 200, `${workspaceKey}-participant-roster.csv`, csv);
    return true;
  }
  return false;
}
