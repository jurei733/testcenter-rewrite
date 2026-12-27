import type { OpenMonitorRun, TestRun } from "@testcenter-rewrite-app/domain";
import { escapeCsvCell } from "./csv-escape.js";
import { normalizeExactFilter, resolveOperatorReadLimit } from "./operator-filters.js";

type OpenMonitorRunFilters = {
  loginKey?: string;
  groupKey?: string;
  groupKeys?: string[];
  bookletKey?: string;
  bookletSpecies?: string;
  participantSessionId?: string;
  testRunId?: string;
  unitKey?: string;
  status?: TestRun["status"];
  limit?: number | null;
};

export const filterOpenMonitorRuns = (
  items: OpenMonitorRun[],
  input: OpenMonitorRunFilters
): OpenMonitorRun[] => {
  const filters = {
    loginKey: normalizeExactFilter(input.loginKey),
    groupKey: normalizeExactFilter(input.groupKey),
    groupKeys: input.groupKeys
      ?.map(groupKey => normalizeExactFilter(groupKey))
      .filter((groupKey): groupKey is string => Boolean(groupKey)),
    bookletKey: normalizeExactFilter(input.bookletKey),
    bookletSpecies: normalizeExactFilter(input.bookletSpecies),
    participantSessionId: normalizeExactFilter(input.participantSessionId),
    testRunId: normalizeExactFilter(input.testRunId),
    unitKey: normalizeExactFilter(input.unitKey),
    status: input.status
  };

  const filteredItems = items
    .filter(
      item =>
        (!filters.loginKey || item.loginKey === filters.loginKey) &&
        (!filters.groupKey || item.groupKey === filters.groupKey) &&
        (!filters.groupKeys?.length || filters.groupKeys.includes(item.groupKey)) &&
        (!filters.bookletKey ||
          item.bookletKey === filters.bookletKey ||
          item.bookletAssignmentKey === filters.bookletKey ||
          item.participantRosterEntry?.bookletKey === filters.bookletKey) &&
        (!filters.bookletSpecies ||
          item.bookletSpecies === filters.bookletSpecies) &&
        (!filters.participantSessionId ||
          item.participantSessionId === filters.participantSessionId) &&
        (!filters.testRunId || item.testRunId === filters.testRunId) &&
        (!filters.unitKey || item.currentUnitKey === filters.unitKey) &&
        (!filters.status || item.status === filters.status)
    );
  return input.limit === null
    ? filteredItems
    : filteredItems.slice(0, resolveOperatorReadLimit(input.limit));
};

export const formatOpenMonitorRunsCsv = (input: {
  tenantKey: string;
  workspaceKey: string;
  items: OpenMonitorRun[];
}): string => {
  const header = [
    "tenantKey",
    "workspaceKey",
    "participantSessionId",
    "testRunId",
    "loginKey",
    "groupKey",
    "executionMode",
    "bookletKey",
    "bookletLabel",
    "bookletSpecies",
    "bookletError",
    "bookletAssignmentKey",
    "bookletStates",
    "testState",
    "status",
    "locked",
    "currentUnitKey",
    "currentUnitLabel",
    "currentBlockKey",
    "currentBlockLabel",
    "activeTestletTimer",
    "updatedAt",
    "rosterBookletKey",
    "rosterDisplayName",
    "currentUnitState"
  ];

  return [
    header.join(","),
    ...input.items.map(item =>
      [
        input.tenantKey,
        input.workspaceKey,
        item.participantSessionId,
        item.testRunId,
        item.loginKey,
        item.groupKey,
        item.executionMode,
        item.bookletKey,
        item.bookletLabel ?? item.bookletKey,
        item.bookletSpecies ?? "",
        item.bookletError ?? "",
        item.bookletAssignmentKey,
        JSON.stringify(item.bookletStates),
        JSON.stringify(item.testState),
        item.status,
        item.locked ? "true" : "false",
        item.currentUnitKey ?? "",
        item.currentUnitLabel ?? "",
        item.currentBlockKey ?? "",
        item.currentBlockLabel ?? "",
        item.activeTestletTimer
          ? JSON.stringify(item.activeTestletTimer)
          : "",
        item.updatedAt,
        item.participantRosterEntry?.bookletKey ?? "",
        item.participantRosterEntry?.displayName ?? "",
        item.currentUnitState ? JSON.stringify(item.currentUnitState) : ""
      ]
        .map(escapeCsvCell)
        .join(",")
    )
  ].join("\n") + "\n";
};
