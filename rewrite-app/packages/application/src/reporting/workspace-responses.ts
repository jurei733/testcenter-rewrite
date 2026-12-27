import { serializeVeronaUnitResponse } from "@testcenter-rewrite-app/contracts";
import type {
  ContentRelease,
  ContentReleaseBookletEntry,
  ParticipantSession,
  TestRun,
  Workspace,
  WorkspaceDetailedResponse
} from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "../first-slice-error.js";
import type { FirstSliceRepository } from "../ports/repository-contracts.js";
import { normalizeExactFilter, resolveOperatorReadLimit } from "../operator-filters.js";
import {
  originalParticipantGroupKeysEqual as sameOriginalTestName
} from "../original-participant-group.js";
import {
  assertOriginalUnitParent,
  assertOriginalUnitRecord,
  originalUnitRecordKey
} from "../original-unit-record.js";
import { normalizeTestRun, toPublicParticipantRosterEntry } from "../participant-run-projection.js";
import { resultParentUnavailable } from "../result-artifact-parent.js";

type DetailedResponseFilters = {
  loginKey?: string;
  groupKey?: string;
  groupKeys?: string[];
  bookletKey?: string;
  participantSessionId?: string;
  testRunId?: string;
  unitKey?: string;
  status?: TestRun["status"];
  limit?: number;
  limitMaximum?: number;
};

export type WorkspaceResponseRun = {
  run: TestRun;
  person: ParticipantSession | undefined;
  responses: Map<string, string>;
};

export const mergeNativeUnitResponses = async (
  repository: Pick<FirstSliceRepository, "listOriginalUnitsByWorkspace">,
  { tenantId, workspaceId }: Workspace,
  selectedRuns: ReadonlyMap<string, WorkspaceResponseRun>,
  resolveBooklet: (run: TestRun) => ContentReleaseBookletEntry | undefined | Promise<ContentReleaseBookletEntry | undefined>,
  unitKeyFilter?: string
): Promise<void> => {
  if (!selectedRuns.size) {
    return;
  }

  const nativeUnits = await repository.listOriginalUnitsByWorkspace(
    tenantId, workspaceId, [...selectedRuns.keys()], { includeLegacyAttachmentParts: true }
  );
  const projectedNativeKeys = new Set<string>();
  for (const unit of nativeUnits) {
    const entry = selectedRuns.get(unit.testRunId);
    if (!entry) {
      throw resultParentUnavailable();
    }
    assertOriginalUnitRecord(unit);
    assertOriginalUnitParent(unit, entry.run, entry.person);
    // An unknown or state-only native Unit contributes no response, as in the group count.
    if (unit.unknownHistory || !unit.parts.length) {
      continue;
    }
    const { responses } = entry;
    const storedResponseKey = responses.has(unit.unitName)
      ? unit.unitName
      : [...responses.keys()].find(key => sameOriginalTestName(key, unit.unitName)) ?? unit.unitName;
    const booklet = await resolveBooklet(entry.run);
    const matchingUnitKeys = booklet?.unitEntries
      .map(entry => entry.unitKey)
      .filter(key => sameOriginalTestName(key, unit.unitName)) ?? [];
    const expectedUnitKey = matchingUnitKeys.includes(unit.unitName)
      ? unit.unitName
      : matchingUnitKeys.length === 1 ? matchingUnitKeys[0]! : storedResponseKey;
    // Retain explicit reads by the old spelling unless it identifies a separate booklet Unit.
    const legacyAlias = expectedUnitKey !== storedResponseKey && !matchingUnitKeys.includes(storedResponseKey)
      ? storedResponseKey
      : undefined;
    const unitKey = unitKeyFilter && unitKeyFilter === legacyAlias ? legacyAlias : expectedUnitKey;
    if (unitKeyFilter && unitKey !== unitKeyFilter) {
      continue;
    }
    const nativeKey = originalUnitRecordKey({ testRunId: unit.testRunId, unitName: unitKey });
    if (projectedNativeKeys.has(nativeKey)) {
      throw new FirstSliceError(409, "original_unit_ambiguous", "The stored Unit identity is ambiguous.");
    }
    projectedNativeKeys.add(nativeKey);
    if (legacyAlias && legacyAlias !== unitKey) {
      responses.delete(legacyAlias);
    }
    responses.set(unitKey, serializeVeronaUnitResponse({
      unitState: {
        dataParts: Object.fromEntries(unit.parts.map(part => [part.id, part.content])),
        unitStateDataType: unit.parts.at(-1)?.responseType
      }
    }));
  }
};

export const listDetailedResponsesForWorkspace = async (
  repository: Pick<FirstSliceRepository,
    | "getContentReleaseById"
    | "listOriginalUnitsByWorkspace"
    | "listParticipantRosterEntriesByWorkspace"
    | "listParticipantSessionsByWorkspace"
    | "listTestRunsByWorkspace"
  >,
  workspace: Workspace,
  input: DetailedResponseFilters & { tenantKey: string; workspaceKey: string },
  projectRelease: (release: ContentRelease) => Promise<ContentRelease>
): Promise<WorkspaceDetailedResponse[]> => {
  const { tenantId, workspaceId } = workspace;
  const { tenantKey, workspaceKey } = input;
  const [participantSessions, participantRosterEntries, testRuns] = await Promise.all([
    repository.listParticipantSessionsByWorkspace(tenantId, workspaceId),
    repository.listParticipantRosterEntriesByWorkspace(tenantId, workspaceId),
    repository.listTestRunsByWorkspace(tenantId, workspaceId)
  ]);
  const participantSessionsById = new Map(
    participantSessions.map(person => [person.participantSessionId, person])
  );
  const participantRosterEntriesByLoginKey = new Map(
    participantRosterEntries.map(entry => [entry.loginKey, entry])
  );
  const filters = {
    loginKey: normalizeExactFilter(input.loginKey),
    groupKey: normalizeExactFilter(input.groupKey),
    groupKeys: input.groupKeys
      ?.map(groupKey => normalizeExactFilter(groupKey))
      .filter((groupKey): groupKey is string => Boolean(groupKey)),
    bookletKey: normalizeExactFilter(input.bookletKey),
    participantSessionId: normalizeExactFilter(input.participantSessionId),
    testRunId: normalizeExactFilter(input.testRunId),
    unitKey: normalizeExactFilter(input.unitKey),
    status: input.status
  };
  const groupKeys = filters.groupKeys && new Set(filters.groupKeys);

  const selectedRuns = new Map(testRuns.flatMap(rawRun => {
    const run = normalizeTestRun(rawRun);
    const person = participantSessionsById.get(run.participantSessionId);
    const loginKey = person?.loginKey ?? "";
    const groupKey = person?.groupKey ?? "";
    const rosterEntry = person ? participantRosterEntriesByLoginKey.get(loginKey) ?? null : null;
    if (
      (filters.loginKey && loginKey !== filters.loginKey) ||
      (filters.groupKey && groupKey !== filters.groupKey) ||
      (groupKeys?.size && !groupKeys.has(groupKey)) ||
      (filters.bookletKey && run.bookletKey !== filters.bookletKey) ||
      (filters.participantSessionId && run.participantSessionId !== filters.participantSessionId) ||
      (filters.testRunId && run.testRunId !== filters.testRunId) ||
      (filters.status && run.status !== filters.status)
    ) {
      return [];
    }
    return [[run.testRunId, {
      run, person, loginKey, groupKey, rosterEntry,
      responses: new Map(Object.entries(run.unitResponses))
    }] as const];
  }));
  const releases = new Map<string, Promise<ContentRelease | null>>();
  const resolveBooklet = async (run: TestRun) => {
    let release = releases.get(run.contentReleaseId);
    if (!release) {
      release = repository.getContentReleaseById(run.contentReleaseId).then(async stored => {
        if (!stored || stored.tenantId !== tenantId || stored.workspaceId !== workspaceId) {
          return null;
        }
        try {
          return await projectRelease(stored);
        } catch (error) {
          if (error instanceof FirstSliceError && error.errorCode === "workspace_file_runtime_unavailable") {
            return stored;
          }
          throw error;
        }
      });
      releases.set(run.contentReleaseId, release);
    }
    return (await release)?.runtimeSnapshot.bookletEntries.find(entry => entry.bookletKey === run.bookletKey);
  };
  await mergeNativeUnitResponses(repository, workspace, selectedRuns, resolveBooklet, filters.unitKey);

  const rows: WorkspaceDetailedResponse[] = [];
  for (const { run, loginKey, groupKey, rosterEntry, responses } of selectedRuns.values()) {
    for (const [unitKey, response] of responses) {
      if (filters.unitKey && unitKey !== filters.unitKey) {
        continue;
      }
      rows.push({
        tenantKey,
        workspaceKey,
        loginKey,
        groupKey,
        participantRosterEntry: toPublicParticipantRosterEntry(rosterEntry),
        participantSessionId: run.participantSessionId,
        testRunId: run.testRunId,
        bookletKey: run.bookletKey,
        unitKey,
        response,
        responseLength: response.length,
        status: run.status,
        updatedAt: run.updatedAt,
        completedAt: run.completedAt
      });
    }
  }
  return rows.sort(
    (left, right) =>
      left.loginKey.localeCompare(right.loginKey) ||
      left.participantSessionId.localeCompare(right.participantSessionId) ||
      left.testRunId.localeCompare(right.testRunId) ||
      left.unitKey.localeCompare(right.unitKey)
  ).slice(0, resolveOperatorReadLimit(input.limit, input.limitMaximum));
};
