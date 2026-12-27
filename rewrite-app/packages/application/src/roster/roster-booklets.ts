import type {
  ContentRelease,
  ParticipantRosterEntry,
  WorkspaceParticipantRosterItem
} from "@testcenter-rewrite-app/domain";
import { toPublicParticipantRosterEntry } from "../participant-run-projection.js";

export type RosterBooklets = Partial<Pick<ParticipantRosterEntry, 'bookletKey' | 'bookletKeys' | 'bookletStatePresets' | 'bookletAssignments'>>;

export const getParticipantRosterBookletKeys = (
  entry: RosterBooklets | null | undefined
): string[] => [
  ...new Set(
    (entry?.bookletAssignments?.length
      ? entry.bookletAssignments.map(assignment => assignment.bookletKey)
      : entry?.bookletKeys?.length
      ? entry.bookletKeys
      : entry?.bookletKey
        ? [entry.bookletKey]
        : []
    )
      .map(bookletKey => bookletKey.trim())
      .filter(Boolean)
  )
];

export const getParticipantRosterBookletAssignments = (
  entry: RosterBooklets | null | undefined
): NonNullable<ParticipantRosterEntry["bookletAssignments"]> => {
  const assignments: NonNullable<ParticipantRosterEntry["bookletAssignments"]> =
    entry?.bookletAssignments?.length
    ? entry.bookletAssignments
    : getParticipantRosterBookletKeys(entry).map(bookletKey => {
        const statePreset = entry?.bookletStatePresets?.[bookletKey] ?? {};
        const stateSuffix = Object.entries(statePreset)
          .map(([stateKey, optionKey]) => `${stateKey}:${optionKey}`)
          .join(";");
        return {
          assignmentKey: stateSuffix ? `${bookletKey}#${stateSuffix}` : bookletKey,
          bookletKey,
          statePreset
        };
      });
  return assignments
    .flatMap(assignment => {
      const bookletKey = String(assignment.bookletKey ?? "").trim();
      const assignmentKey = String(assignment.assignmentKey ?? "").trim();
      if (!bookletKey || !assignmentKey) {
        return [];
      }
      return [
        {
          assignmentKey,
          bookletKey,
          statePreset: Object.fromEntries(
            Object.entries(assignment.statePreset ?? {}).flatMap(
              ([stateKey, optionKey]) => {
                const normalizedStateKey = stateKey.trim();
                const normalizedOptionKey = String(optionKey ?? "").trim();
                return normalizedStateKey && normalizedOptionKey
                  ? [[normalizedStateKey, normalizedOptionKey]]
                  : [];
              }
            )
          ),
          ...(() => {
            const accessCodes = [
              ...new Set(
                (assignment.accessCodes ?? [])
                  .map(code => String(code ?? "").trim())
                  .filter(Boolean)
              )
            ];
            return accessCodes.length > 0 ? { accessCodes } : {};
          })()
        }
      ];
    })
    .filter(
      (assignment, index, allAssignments) =>
        allAssignments.findIndex(
          candidate => candidate.assignmentKey === assignment.assignmentKey
        ) === index
    );
};

export const buildParticipantRosterReadItems = (
  entries: ParticipantRosterEntry[],
  activeContentRelease: ContentRelease | undefined
): WorkspaceParticipantRosterItem[] => {
  const activeBookletKeys = new Set(
    activeContentRelease?.runtimeSnapshot.bookletEntries.map(
      booklet => booklet.bookletKey
    ) ?? []
  );

  return entries
    .map(entry => {
      const validationWarnings: WorkspaceParticipantRosterItem["validationWarnings"] =
        [];

      const bookletKeys = getParticipantRosterBookletKeys(entry);
      if (bookletKeys.length > 0 && !activeContentRelease) {
        validationWarnings.push({
          code: "active_content_release_missing",
          message:
            "Booklet assignment cannot be validated because the workspace has no active content release."
        });
      } else {
        for (const bookletKey of bookletKeys) {
          if (!activeBookletKeys.has(bookletKey)) {
            validationWarnings.push({
              code: "booklet_not_found_in_active_release",
              message: `Booklet '${bookletKey}' is not part of the active content release.`
            });
            continue;
          }
          const booklet = activeContentRelease?.runtimeSnapshot.bookletEntries.find(
            candidate => candidate.bookletKey === bookletKey
          );
          const assignmentPresets = getParticipantRosterBookletAssignments(entry)
            .filter(assignment => assignment.bookletKey === bookletKey)
            .map(assignment => assignment.statePreset);
          for (const [stateKey, optionKey] of assignmentPresets.flatMap(
            statePreset => Object.entries(statePreset)
          )) {
            const state = booklet?.stateEntries?.find(
              candidate => candidate.stateKey === stateKey
            );
            if (!state) {
              validationWarnings.push({
                code: "booklet_state_not_found_in_active_release",
                message: `State '${stateKey}' preset for booklet '${bookletKey}' is not part of the active content release.`
              });
            } else if (!state.options.some(option => option.optionKey === optionKey)) {
              validationWarnings.push({
                code: "booklet_state_option_not_found_in_active_release",
                message: `Option '${optionKey}' for state '${stateKey}' preset for booklet '${bookletKey}' is not part of the active content release.`
              });
            }
          }
        }
      }

      return {
        ...toPublicParticipantRosterEntry(entry),
        validationWarnings
      };
    })
    .sort((left, right) => left.loginKey.localeCompare(right.loginKey));
};
