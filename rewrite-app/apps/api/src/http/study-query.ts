import type { MonitorOpenRunsQuery } from "@testcenter-rewrite-app/contracts";
import { testRunStatuses } from "@testcenter-rewrite-app/domain";
import type { TestRunStatus } from "@testcenter-rewrite-app/domain";
import type { ServerResponse } from "node:http";
import { URL } from "node:url";
import { parseOperatorReadLimit, readOptionalQueryValue } from "./query.js";
import { sendError } from "./responses.js";

type StudyMonitorParticipantMatrixQuery = {
  loginKey?: string;
  groupKey?: string;
  bookletKey?: string;
  unitKey?: string;
  testRunStatus?: TestRunStatus | "not_started";
  answerState?: "answered" | "missing";
  limit?: number;
};

export const parseMonitorOpenRunsQuery = (
  url: URL,
  response: ServerResponse
): MonitorOpenRunsQuery | null => {
  const status = readOptionalQueryValue(url, "status");
  if (status && !testRunStatuses.includes(status as TestRunStatus)) {
    sendError(
      response,
      400,
      "open_runs_status_invalid",
      `Open runs status '${status}' is not supported.`
    );
    return null;
  }

  const limitResult = parseOperatorReadLimit(
    url,
    response,
    "open_runs_limit_invalid",
    "Open runs limit must be an integer between 1 and 500."
  );
  if (!limitResult.ok) {
    return null;
  }

  return {
    loginKey: readOptionalQueryValue(url, "loginKey"),
    groupKey: readOptionalQueryValue(url, "groupKey"),
    bookletKey: readOptionalQueryValue(url, "bookletKey"),
    bookletSpecies: readOptionalQueryValue(url, "bookletSpecies"),
    participantSessionId: readOptionalQueryValue(url, "participantSessionId"),
    testRunId: readOptionalQueryValue(url, "testRunId"),
    unitKey: readOptionalQueryValue(url, "unitKey"),
    status: status as TestRunStatus | undefined,
    limit: limitResult.limit
  };
};

export const parseStudyMonitorParticipantMatrixQuery = (
  url: URL,
  response: ServerResponse
): StudyMonitorParticipantMatrixQuery | null => {
  const testRunStatus =
    url.searchParams.get("testRunStatus")?.trim() || undefined;
  if (
    testRunStatus &&
    testRunStatus !== "not_started" &&
    !testRunStatuses.includes(testRunStatus as TestRunStatus)
  ) {
    sendError(
      response,
      400,
      "invalid_study_monitor_matrix_status_filter",
      "testRunStatus must be one of not_started, created, running, paused, or completed."
    );
    return null;
  }

  const answerState = url.searchParams.get("answerState")?.trim() || undefined;
  if (answerState && answerState !== "answered" && answerState !== "missing") {
    sendError(
      response,
      400,
      "invalid_study_monitor_matrix_answer_filter",
      "answerState must be answered or missing."
    );
    return null;
  }

  const limitResult = parseOperatorReadLimit(
    url,
    response,
    "invalid_study_monitor_matrix_limit",
    "limit must be an integer from 1 to 500."
  );
  if (!limitResult.ok) {
    return null;
  }

  return {
    loginKey: readOptionalQueryValue(url, "loginKey"),
    groupKey: readOptionalQueryValue(url, "groupKey"),
    bookletKey: readOptionalQueryValue(url, "bookletKey"),
    unitKey: readOptionalQueryValue(url, "unitKey"),
    testRunStatus: testRunStatus as TestRunStatus | "not_started" | undefined,
    answerState: answerState as "answered" | "missing" | undefined,
    limit: limitResult.limit
  };
};
