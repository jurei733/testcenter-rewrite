import type {
  ContentRelease,
  ContentReleaseRuntimeSnapshot,
  ParticipantCurrentRunState,
  TestRun
} from "@testcenter-rewrite-app/domain";
import { isUnitLeaveLocked } from "./leave-lock.js";
import { resolveParticipantExecutionMode } from "../participant-run-projection.js";
import { resolveVisibleBookletUnits } from "../runtime-booklet-path.js";
import { toDisplayLabel } from "../source/content-normalization.js";
import { findClosedTimedTestlet } from "./timed-leave.js";

export const resolveRuntimeUnit = (
  contentRelease: ContentRelease,
  bookletKey: string,
  unitKey: string | null
): {
  unitKey: string | null;
  displayLabel: string | null;
  description?: string | null;
  content?: string | null;
  player?: NonNullable<ContentReleaseRuntimeSnapshot["playerEntries"]>[number] | null;
  unitDefinition?: string | null;
  unitDefinitionType?: string | null;
  testletPath: string[];
} => {
  if (!unitKey) {
    return {
      unitKey: null,
      displayLabel: null,
      description: null,
      content: null,
      player: null,
      unitDefinition: null,
      unitDefinitionType: null,
      testletPath: []
    };
  }

  const bookletEntry =
    contentRelease.runtimeSnapshot.bookletEntries.find(
      candidate => candidate.bookletKey === bookletKey
    ) ?? contentRelease.runtimeSnapshot.bookletEntries[0];

  const unitEntry =
    bookletEntry?.unitEntries.find(candidate => candidate.unitKey === unitKey) ?? null;

  return {
    unitKey,
    displayLabel: unitEntry?.displayLabel ?? toDisplayLabel("Unit", unitKey),
    description: unitEntry?.description ?? null,
    content: unitEntry?.content ?? null,
    player:
      contentRelease.runtimeSnapshot.playerEntries?.find(
        player => player.playerKey === unitEntry?.playerKey
      ) ?? null,
    unitDefinition: unitEntry?.unitDefinition ?? null,
    unitDefinitionType: unitEntry?.unitDefinitionType ?? null,
    testletPath: unitEntry?.testletPath ?? []
  };
};

export const resolveRuntimeBookletAssets = (
  contentRelease: ContentRelease,
  bookletKey: string
): NonNullable<ParticipantCurrentRunState["bookletAssets"]> => {
  const bookletEntry =
    contentRelease.runtimeSnapshot.bookletEntries.find(
      candidate => candidate.bookletKey === bookletKey
    ) ?? contentRelease.runtimeSnapshot.bookletEntries[0];
  const units = (bookletEntry?.unitEntries ?? []).flatMap(unitEntry => {
    const unitDefinition = unitEntry.unitDefinition;
    const playerKey = unitEntry.playerKey?.trim();
    if (!unitDefinition?.trim() || !playerKey) {
      return [];
    }
    return [
      {
        unitKey: unitEntry.unitKey,
        playerKey,
        unitDefinition,
        unitDefinitionType:
          unitEntry.unitDefinitionType?.trim() || playerKey
      }
    ];
  });
  const playerKeys = new Set(units.map(unit => unit.playerKey));
  const players = (contentRelease.runtimeSnapshot.playerEntries ?? []).filter(
    player => playerKeys.has(player.playerKey)
  );
  return { units, players };
};

export const resolveRuntimeBookletUnits = (
  contentRelease: ContentRelease,
  bookletKey: string,
  testRun: TestRun
): Array<{
  unitKey: string;
  displayLabel: string;
  shortLabel?: string;
  description?: string;
  content?: string;
  testletPath: string[];
  isLocked: boolean;
}> => {
  const bookletEntry =
    contentRelease.runtimeSnapshot.bookletEntries.find(
      candidate => candidate.bookletKey === bookletKey
    ) ?? contentRelease.runtimeSnapshot.bookletEntries[0];
  const { forceNaviRestrictions } = resolveParticipantExecutionMode(testRun.executionMode);

  return (
    resolveVisibleBookletUnits(bookletEntry, testRun).map(unitEntry => ({
      unitKey: unitEntry.unitKey,
      displayLabel: unitEntry.displayLabel,
      ...(unitEntry.shortLabel ? { shortLabel: unitEntry.shortLabel } : {}),
      testletPath: unitEntry.testletPath ?? [],
      isLocked: isUnitLeaveLocked(bookletEntry, testRun, unitEntry.unitKey) ||
        (forceNaviRestrictions && Boolean(findClosedTimedTestlet(bookletEntry, testRun, unitEntry))),
      ...(unitEntry.description ? { description: unitEntry.description } : {}),
      ...(unitEntry.content ? { content: unitEntry.content } : {})
    })) ?? []
  );
};
