import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import type {
  GetParticipantSessionResponse,
  ImportParticipantRosterRequest,
  ImportParticipantRosterResponse,
  ListParticipantRosterResponse,
  ListParticipantSessionsResponse
} from "@testcenter-rewrite-app/contracts";
import { participantSessionStatuses } from "@testcenter-rewrite-app/domain";
import type { ParticipantSessionStatus } from "@testcenter-rewrite-app/domain";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { sendCsv, sendError, sendJson } from "./responses.js";

type RosterRequest = HttpRequest & {
  services: { workspaceAdminRead: Pick<FirstSliceServices["workspaceAdminRead"],
    | "exportParticipantSessionsCsv"
    | "getParticipantSessionDetail"
    | "importParticipantRoster"
    | "listParticipantRoster"
    | "listParticipantSessions"
  > };
  readRequestJsonBody: <T>() => Promise<T>;
  participantSessionListMatch: RegExpExecArray | null;
  participantSessionDetailMatch: RegExpExecArray | null;
  participantSessionCsvExportMatch: RegExpExecArray | null;
  participantRosterMatch: RegExpExecArray | null;
};

export async function handleRosterHttp(input: RosterRequest): Promise<boolean> {
  const {
    request,
    response,
    url,
    services,
    readRequestJsonBody,
    participantSessionListMatch,
    participantSessionDetailMatch,
    participantSessionCsvExportMatch,
    participantRosterMatch
  } = input;

  if (request.method === "GET" && participantSessionListMatch?.groups) {
    const tenantKey = decodeRouteGroup(participantSessionListMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      participantSessionListMatch.groups.workspaceKey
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

    const status = url.searchParams.get("status")?.trim() || undefined;
    if (
      status &&
      !participantSessionStatuses.includes(status as ParticipantSessionStatus)
    ) {
      sendError(
        response,
        400,
        "participant_session_status_invalid",
        `Participant session status '${status}' is not supported.`
      );
      return true;
    }

    const groupKey = url.searchParams.get("groupKey")?.trim() || undefined;
    const loginKey = url.searchParams.get("loginKey")?.trim() || undefined;
    const bookletKey =
      url.searchParams.get("bookletKey")?.trim() || undefined;
    const contentReleaseId =
      url.searchParams.get("contentReleaseId")?.trim() || undefined;
    const limitRawValue = url.searchParams.get("limit")?.trim() || undefined;
    const limit = limitRawValue
      ? Number.parseInt(limitRawValue, 10)
      : undefined;
    if (
      limitRawValue &&
      (!/^\d+$/.test(limitRawValue) || !limit || limit < 1 || limit > 500)
    ) {
      sendError(
        response,
        400,
        "participant_session_limit_invalid",
        "Participant session limit must be an integer between 1 and 500."
      );
      return true;
    }

    const items = await services.workspaceAdminRead.listParticipantSessions({
      tenantKey,
      workspaceKey,
      status: status as ParticipantSessionStatus | undefined,
      groupKey,
      loginKey,
      bookletKey,
      contentReleaseId,
      limit
    });
    sendJson<ListParticipantSessionsResponse>(response, 200, { items });
    return true;
  }

  if (request.method === "GET" && participantSessionCsvExportMatch?.groups) {
    const tenantKey = decodeRouteGroup(
      participantSessionCsvExportMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      participantSessionCsvExportMatch.groups.workspaceKey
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

    const status = url.searchParams.get("status")?.trim() || undefined;
    if (
      status &&
      !participantSessionStatuses.includes(status as ParticipantSessionStatus)
    ) {
      sendError(
        response,
        400,
        "participant_session_status_invalid",
        `Participant session status '${status}' is not supported.`
      );
      return true;
    }

    const groupKey = url.searchParams.get("groupKey")?.trim() || undefined;
    const loginKey = url.searchParams.get("loginKey")?.trim() || undefined;
    const bookletKey =
      url.searchParams.get("bookletKey")?.trim() || undefined;
    const contentReleaseId =
      url.searchParams.get("contentReleaseId")?.trim() || undefined;
    const limitRawValue = url.searchParams.get("limit")?.trim() || undefined;
    const limit = limitRawValue
      ? Number.parseInt(limitRawValue, 10)
      : undefined;
    if (
      limitRawValue &&
      (!/^\d+$/.test(limitRawValue) || !limit || limit < 1 || limit > 500)
    ) {
      sendError(
        response,
        400,
        "participant_session_limit_invalid",
        "Participant session limit must be an integer between 1 and 500."
      );
      return true;
    }

    const csv = await services.workspaceAdminRead.exportParticipantSessionsCsv({
      tenantKey,
      workspaceKey,
      status: status as ParticipantSessionStatus | undefined,
      groupKey,
      loginKey,
      bookletKey,
      contentReleaseId,
      limit
    });
    sendCsv(response, 200, `${workspaceKey}-participant-sessions.csv`, csv);
    return true;
  }

  if (request.method === "GET" && participantSessionDetailMatch?.groups) {
    const tenantKey = decodeRouteGroup(
      participantSessionDetailMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      participantSessionDetailMatch.groups.workspaceKey
    );
    const participantSessionId = decodeRouteGroup(
      participantSessionDetailMatch.groups.participantSessionId
    );
    if (!tenantKey || !workspaceKey || !participantSessionId) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey, workspaceKey, and participantSessionId are required."
      );
      return true;
    }

    const participantSessionDetail =
      await services.workspaceAdminRead.getParticipantSessionDetail({
        tenantKey,
        workspaceKey,
        participantSessionId
      });
    sendJson<GetParticipantSessionResponse>(response, 200, {
      participantSessionDetail
    });
    return true;
  }

  if (request.method === "GET" && participantRosterMatch?.groups) {
    const tenantKey = decodeRouteGroup(participantRosterMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      participantRosterMatch.groups.workspaceKey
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

    const payload = await services.workspaceAdminRead.listParticipantRoster({
      tenantKey,
      workspaceKey
    });
    sendJson<ListParticipantRosterResponse>(response, 200, payload);
    return true;
  }

  if (request.method === "POST" && participantRosterMatch?.groups) {
    const tenantKey = decodeRouteGroup(participantRosterMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      participantRosterMatch.groups.workspaceKey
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

    const body = await readRequestJsonBody<ImportParticipantRosterRequest>();
    const hasSupportedRosterSource =
      typeof body?.rosterText === "string" ||
      Array.isArray(body?.rosterText) ||
      (typeof body?.rosterText === "object" && body.rosterText !== null);
    if (!hasSupportedRosterSource) {
      sendError(
        response,
        400,
        "participant_roster_request_invalid",
        "rosterText must be a string, JSON object, or JSON array."
      );
      return true;
    }

    const result = await services.workspaceAdminRead.importParticipantRoster({
      tenantKey,
      workspaceKey,
      rosterText: body.rosterText
    });
    sendJson<ImportParticipantRosterResponse>(response, 201, result);
    return true;
  }
  return false;
}
