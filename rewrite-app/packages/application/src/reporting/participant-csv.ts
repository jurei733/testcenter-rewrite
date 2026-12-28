import type {
  WorkspaceParticipantRosterItem,
  WorkspaceParticipantSessionListItem
} from "@testcenter-rewrite-app/domain";
import { escapeCsvCell } from "../csv-escape.js";
import { resolveParticipantGroupLabel } from "./participant-group-labels.js";
import { normalizeParticipantExecutionMode } from "../participant-run-projection.js";
import {
  getParticipantRosterBookletAssignments,
  getParticipantRosterBookletKeys
} from "../roster/roster-booklets.js";

export const formatParticipantRosterCsv = (input: {
  tenantKey: string;
  workspaceKey: string;
  items: WorkspaceParticipantRosterItem[];
}): string => {
  const header = [
    "tenantKey",
    "workspaceKey",
    "participantRosterEntryId",
    "loginKey",
    "executionMode",
    "groupKey",
    "groupLabel",
    "bookletKey",
    "displayName",
    "passwordRequired",
    "importedAt",
    "validationWarningCodes",
    "validationWarningMessages",
    "bookletKeys",
    "bookletStatePresets",
    "bookletAssignments",
    "validFrom",
    "validTo",
    "validForMinutes"
  ];
  const rows = [...input.items].sort(
    (left, right) =>
      left.loginKey.localeCompare(right.loginKey) ||
      left.participantRosterEntryId.localeCompare(right.participantRosterEntryId)
  );

  return [
    header.join(","),
    ...rows.map(item =>
      [
        input.tenantKey,
        input.workspaceKey,
        item.participantRosterEntryId,
        item.loginKey,
        normalizeParticipantExecutionMode(item.executionMode),
        item.groupKey,
        resolveParticipantGroupLabel(item, item.groupKey),
        item.bookletKey ?? "",
        item.displayName ?? "",
        item.passwordRequired ? "true" : "false",
        item.importedAt,
        item.validationWarnings.map(warning => warning.code).join("|"),
        item.validationWarnings.map(warning => warning.message).join("|"),
        getParticipantRosterBookletKeys(item).join("|"),
        JSON.stringify(item.bookletStatePresets ?? {}),
        JSON.stringify(getParticipantRosterBookletAssignments(item)),
        item.validFrom ?? "",
        item.validTo ?? "",
        item.validForMinutes?.toString() ?? ""
      ]
        .map(escapeCsvCell)
        .join(",")
    )
  ].join("\n") + "\n";
};

export const formatParticipantSessionsCsv = (input: {
  tenantKey: string;
  workspaceKey: string;
  items: WorkspaceParticipantSessionListItem[];
}): string => {
  const header = [
    "tenantKey",
    "workspaceKey",
    "participantSessionId",
    "loginKey",
    "groupKey",
    "groupLabel",
    "executionMode",
    "sessionStatus",
    "createdAt",
    "contentReleaseId",
    "releaseLabel",
    "latestTestRunId",
    "latestBookletKey",
    "latestRunStatus",
    "latestCurrentUnitKey",
    "latestRunUpdatedAt",
    "rosterBookletKey",
    "rosterDisplayName",
    "validUntil"
  ];

  return [
    header.join(","),
    ...input.items.map(item =>
      [
        input.tenantKey,
        input.workspaceKey,
        item.participantSession.participantSessionId,
        item.participantSession.loginKey,
        item.participantSession.groupKey,
        resolveParticipantGroupLabel(
          item.participantRosterEntry,
          item.participantSession.groupKey
        ),
        normalizeParticipantExecutionMode(
          item.latestTestRun?.executionMode ??
            item.participantSession.executionMode ??
            item.participantRosterEntry?.executionMode
        ),
        item.participantSession.status,
        item.participantSession.createdAt,
        item.participantSession.contentReleaseId ?? "",
        item.contentRelease?.releaseLabel ?? "",
        item.latestTestRun?.testRunId ?? "",
        item.latestTestRun?.bookletKey ?? "",
        item.latestTestRun?.status ?? "",
        item.latestTestRun?.currentUnitKey ?? "",
        item.latestTestRun?.updatedAt ?? "",
        item.participantRosterEntry?.bookletKey ?? "",
        item.participantRosterEntry?.displayName ?? "",
        item.participantSession.validUntil ?? ""
      ]
        .map(escapeCsvCell)
        .join(",")
    )
  ].join("\n") + "\n";
};
