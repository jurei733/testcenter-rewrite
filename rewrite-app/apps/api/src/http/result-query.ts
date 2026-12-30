import type {
  DetailedResponseListQuery,
  WorkspaceReviewListQuery
} from "@testcenter-rewrite-app/contracts";
import { testRunStatuses } from "@testcenter-rewrite-app/domain";
import type { TestRunStatus } from "@testcenter-rewrite-app/domain";
import type { ServerResponse } from "node:http";
import { URL } from "node:url";
import { parseGroupKeyQuery, parseOperatorReadLimit, readOptionalQueryValue } from "./query.js";
import { sendError } from "./responses.js";

export const parseDetailedResponseListQuery = (
  url: URL,
  response: ServerResponse,
  maximumLimit = 500
): DetailedResponseListQuery | null => {
  const groupFilter = parseGroupKeyQuery(url, response);
  if (!groupFilter.ok) {
    return null;
  }
  const status = readOptionalQueryValue(url, "status");
  if (status && !testRunStatuses.includes(status as TestRunStatus)) {
    sendError(
      response,
      400,
      "detailed_response_status_invalid",
      `Detailed response status '${status}' is not supported.`
    );
    return null;
  }

  const limitResult = parseOperatorReadLimit(
    url,
    response,
    "detailed_response_limit_invalid",
    `Detailed response limit must be an integer between 1 and ${maximumLimit}.`,
    maximumLimit
  );
  if (!limitResult.ok) {
    return null;
  }

  return {
    loginKey: readOptionalQueryValue(url, "loginKey"),
    groupKey: groupFilter.groupKey,
    groupKeys: groupFilter.groupKeys,
    bookletKey: readOptionalQueryValue(url, "bookletKey"),
    participantSessionId: readOptionalQueryValue(url, "participantSessionId"),
    testRunId: readOptionalQueryValue(url, "testRunId"),
    unitKey: readOptionalQueryValue(url, "unitKey"),
    status: status as TestRunStatus | undefined,
    limit: limitResult.limit
  };
};

export const parseParticipantTestLogListQuery = (
  url: URL,
  response: ServerResponse
): {
  loginKey?: string;
  groupKey?: string;
  groupKeys?: string[];
  bookletKey?: string;
  testRunId?: string;
  unitKey?: string;
  logKey?: string;
  limit?: number;
} | null => {
  const groupFilter = parseGroupKeyQuery(url, response);
  if (!groupFilter.ok) {
    return null;
  }
  const limitRawValue = url.searchParams.get("limit")?.trim() || undefined;
  const limit = limitRawValue ? Number.parseInt(limitRawValue, 10) : undefined;
  if (
    limitRawValue &&
    (!/^\d+$/.test(limitRawValue) || !limit || limit < 1 || limit > 50_000)
  ) {
    sendError(
      response,
      400,
      "participant_test_log_limit_invalid",
      "Participant test-log limit must be an integer between 1 and 50000."
    );
    return null;
  }
  return {
    loginKey: readOptionalQueryValue(url, "loginKey"),
    groupKey: groupFilter.groupKey,
    groupKeys: groupFilter.groupKeys,
    bookletKey: readOptionalQueryValue(url, "bookletKey"),
    testRunId: readOptionalQueryValue(url, "testRunId"),
    unitKey: readOptionalQueryValue(url, "unitKey"),
    logKey: readOptionalQueryValue(url, "logKey"),
    limit
  };
};

export const parseWorkspaceReviewListQuery = (
  url: URL,
  response: ServerResponse,
  maximumLimit = 500
): WorkspaceReviewListQuery | null => {
  const groupFilter = parseGroupKeyQuery(url, response);
  if (!groupFilter.ok) {
    return null;
  }
  const limitResult = parseOperatorReadLimit(
    url,
    response,
    "workspace_review_limit_invalid",
    `Workspace review limit must be an integer between 1 and ${maximumLimit}.`,
    maximumLimit
  );
  if (!limitResult.ok) {
    return null;
  }

  return {
    loginKey: readOptionalQueryValue(url, "loginKey"),
    groupKey: groupFilter.groupKey,
    groupKeys: groupFilter.groupKeys,
    bookletKey: readOptionalQueryValue(url, "bookletKey"),
    participantSessionId: readOptionalQueryValue(url, "participantSessionId"),
    testRunId: readOptionalQueryValue(url, "testRunId"),
    unitKey: readOptionalQueryValue(url, "unitKey"),
    reviewerId: readOptionalQueryValue(url, "reviewerId"),
    category: readOptionalQueryValue(url, "category"),
    limit: limitResult.limit
  };
};
