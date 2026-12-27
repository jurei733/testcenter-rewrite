import type {
  ContentRelease,
  ParticipantRosterEntry,
  ParticipantRuntimeBooklet,
  PublicParticipantRosterEntry,
  TestRun
} from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "../first-slice-error.js";
import { selectOriginalParticipantAssignments } from "../original-participant-assignments.js";
import {
  originalParticipantGroupKeysEqual as sameOriginalTestName
} from "../original-participant-group.js";
import { parseOriginalTestName } from "../original-test.js";
import { toPublicParticipantRosterEntry } from "../participant-run-projection.js";
import { getParticipantRosterBookletAssignments } from "../roster/roster-booklets.js";
import type { RosterBooklets } from "../roster/roster-booklets.js";

/** XMLFileTesttakers uppercases the authored reference before appending raw
 * Booklet-state presets. Keep this native spelling separate from canonical IDs. */
export const getOriginalParticipantBookletAssignments=(entry:RosterBooklets)=>getParticipantRosterBookletAssignments(entry).map(assignment=>{
  const reference=assignment.bookletKey;
  if(!assignment.assignmentKey.startsWith(reference))throw new FirstSliceError(409,'original_assignment_history_unknown','The authored Original Test reference is unavailable.');
  const nativeReference=reference.replace(/[a-z]/g,letter=>letter.toUpperCase());
  const name=parseOriginalTestName(nativeReference+assignment.assignmentKey.slice(reference.length));
  return{...assignment,bookletKey:name.fileId,assignmentKey:name.name,statePreset:name.states};
});

export const participantRosterRequiresCode = (
  entry: ParticipantRosterEntry | null | undefined
): boolean =>
  getParticipantRosterBookletAssignments(entry).some(
    assignment => (assignment.accessCodes?.length ?? 0) > 0
  );

// Original PHP strtolower folds ASCII codes without conflating Unicode letters.
export const normalizeParticipantCode = (code: string | null | undefined): string =>
  String(code ?? "").trim().replace(/[A-Z]/g, letter => letter.toLowerCase());

export const getParticipantCodeBookletAssignments = (
  entry: ParticipantRosterEntry | null | undefined,
  participantCode: string | null | undefined
): NonNullable<ParticipantRosterEntry["bookletAssignments"]> => {
  const assignments = getParticipantRosterBookletAssignments(entry);
  if (entry?.originalLoginIdentity) return selectOriginalParticipantAssignments(assignments, participantCode);
  if (!assignments.some(assignment => (assignment.accessCodes?.length ?? 0) > 0)) return assignments;
  const normalizedCode = normalizeParticipantCode(participantCode);
  if (!normalizedCode) return [];
  return assignments.filter(
    assignment =>
      !assignment.accessCodes?.length ||
      assignment.accessCodes.some(
        code => normalizeParticipantCode(code) === normalizedCode
      )
  );
};

export const sanitizeParticipantRosterEntryForSession = (
  entry: ParticipantRosterEntry | null,
  participantCode: string | null | undefined
): PublicParticipantRosterEntry | null => {
  if (!entry) {
    return null;
  }
  const bookletAssignments = getParticipantCodeBookletAssignments(
    entry,
    participantCode
  ).map(({ accessCodes: _accessCodes, ...assignment }) => assignment);
  const bookletKeys = [
    ...new Set(bookletAssignments.map(assignment => assignment.bookletKey))
  ];
  return {
    ...toPublicParticipantRosterEntry(entry),
    bookletKey: bookletKeys[0] ?? null,
    bookletKeys,
    bookletAssignments,
    bookletStatePresets: Object.fromEntries(
      Object.entries(entry.bookletStatePresets ?? {}).filter(([bookletKey]) =>
        bookletKeys.includes(bookletKey)
      )
    )
  };
};

export const buildParticipantRuntimeBooklets = (input: {
  contentRelease: ContentRelease;
  participantRosterEntry: ParticipantRosterEntry | null;
  participantCode?: string | null;
  testRuns: TestRun[];
}): ParticipantRuntimeBooklet[] => {
  const assignedBooklets = getParticipantCodeBookletAssignments(
    input.participantRosterEntry,
    input.participantCode
  );
  const releaseBooklets = new Map(
    input.contentRelease.runtimeSnapshot.bookletEntries.map(booklet => [
      booklet.bookletKey,
      booklet
    ])
  );
  const runtimeAssignments =
    assignedBooklets.length > 0 || input.participantRosterEntry?.originalLoginIdentity
      ? assignedBooklets
      : input.contentRelease.runtimeSnapshot.bookletEntries.map(booklet => ({
          assignmentKey: booklet.bookletKey,
          bookletKey: booklet.bookletKey,
          statePreset: {}
        }));

  return runtimeAssignments.flatMap(assignment => {
    const booklet = releaseBooklets.get(assignment.bookletKey);
    if (!booklet) {
      return [];
    }
    const bookletRuns = input.testRuns.filter(
      testRun =>
        (input.participantRosterEntry?.originalLoginIdentity
          ? sameOriginalTestName(testRun.originalResultState?.bookletName ?? testRun.bookletAssignmentKey ?? testRun.bookletKey, assignment.assignmentKey)
          : (testRun.bookletAssignmentKey ?? testRun.bookletKey) === assignment.assignmentKey)
    );
    const hasLockedRun = bookletRuns.some(
      testRun => testRun.status !== "completed" && testRun.locked === true
    );
    const hasOpenRun = bookletRuns.some(testRun => testRun.status !== "completed" &&
      !(input.participantRosterEntry?.originalLoginIdentity && testRun.status === "created" && testRun.originalResultState?.lastOpenedAt === null));
    const hasCompletedRun = bookletRuns.some(
      testRun => testRun.status === "completed"
    );
    return [
      {
        bookletKey: assignment.assignmentKey,
        sourceBookletKey: booklet.bookletKey,
        statePreset: assignment.statePreset,
        displayLabel: booklet.displayLabel,
        customTexts: { ...(booklet.customTexts ?? {}) },
        status: hasLockedRun
          ? ("locked" as const)
          : hasOpenRun
          ? ("in_progress" as const)
          : hasCompletedRun
            ? ("completed" as const)
            : ("available" as const)
      }
    ];
  });
};
