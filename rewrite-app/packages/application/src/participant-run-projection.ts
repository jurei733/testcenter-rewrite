import { normalizeVeronaSharedParameters } from "@testcenter-rewrite-app/contracts";
import {
  defaultParticipantExecutionMode,
  participantExecutionModeDefinitions,
  participantExecutionModes
} from "@testcenter-rewrite-app/domain";
import type {
  ParticipantExecutionMode,
  ParticipantExecutionModeDefinition,
  ParticipantRosterEntry,
  PublicParticipantRosterEntry,
  TestRun
} from "@testcenter-rewrite-app/domain";
import { retainedLegacyTimerPreparation } from "./participant-legacy-timer.js";

export function toPublicParticipantRosterEntry(entry: ParticipantRosterEntry): PublicParticipantRosterEntry;
export function toPublicParticipantRosterEntry(entry: ParticipantRosterEntry | null | undefined): PublicParticipantRosterEntry | null;
export function toPublicParticipantRosterEntry(entry: ParticipantRosterEntry | null | undefined): PublicParticipantRosterEntry | null {
  if (!entry) return null;
  const { originalStudyMonitorMembership: _membership, ...publicEntry } = entry;
  return publicEntry;
}

export const normalizeTestRun = (testRun: TestRun): TestRun => {
  const testletTimers = Object.fromEntries(
    Object.entries(testRun.testletTimers ?? {}).flatMap(([testletKey, timer]) => {
      const normalizedTestletKey = String(timer?.testletKey ?? testletKey).trim();
      const status =
        timer?.status === "running" ||
        timer?.status === "paused" ||
        timer?.status === "expired" ||
        timer?.status === "cancelled"
          ? timer.status
          : null;
      const durationSeconds = Number(timer?.durationSeconds);
      const remainingSeconds = Number(timer?.remainingSeconds);
      if (
        !normalizedTestletKey ||
        !status ||
        !Number.isFinite(durationSeconds) ||
        durationSeconds <= 0
      ) {
        return [];
      }
      const legacyPreparation = retainedLegacyTimerPreparation(testRun, timer);
      return [
        [
          normalizedTestletKey,
          {
            testletKey: normalizedTestletKey,
            status,
            durationSeconds: Math.max(1, Math.ceil(durationSeconds)),
            remainingSeconds: Number.isFinite(remainingSeconds)
              ? Math.max(0, Math.ceil(remainingSeconds))
              : Math.max(1, Math.ceil(durationSeconds)),
            startedAt: timer.startedAt || testRun.createdAt,
            expiresAt: timer.expiresAt ?? null,
            updatedAt: timer.updatedAt || testRun.updatedAt,
            endedAt: timer.endedAt ?? null,
            ...(status === "paused" && timer.interruptedAtUnitKey
              ? {interruptedAtUnitKey: timer.interruptedAtUnitKey} : {}),
            ...(legacyPreparation ? { legacyPreparation } : {})
          }
        ]
      ];
    })
  ) as NonNullable<TestRun["testletTimers"]>;

  return {
    ...testRun,
    locked: testRun.locked === true,
    pauseSource:
      testRun.status === "paused"
        ? testRun.pauseSource === "monitor"
          ? "monitor"
          : "participant"
        : undefined,
    executionMode: normalizeParticipantExecutionMode(testRun.executionMode),
    bookletAssignmentKey:
      String(testRun.bookletAssignmentKey ?? "").trim() || testRun.bookletKey,
    presetBookletStates: Object.fromEntries(
      Object.entries(testRun.presetBookletStates ?? {}).flatMap(
        ([stateKey, optionKey]) => {
          const normalizedStateKey = stateKey.trim();
          const normalizedOptionKey = String(optionKey ?? "").trim();
          return normalizedStateKey && normalizedOptionKey
            ? [[normalizedStateKey, normalizedOptionKey]]
            : [];
        }
      )
    ),
    bookletStates: Object.fromEntries(
      Object.entries(testRun.bookletStates ?? {}).flatMap(
        ([stateKey, optionKey]) => {
          const normalizedStateKey = stateKey.trim();
          const normalizedOptionKey = String(optionKey ?? "").trim();
          return normalizedStateKey && normalizedOptionKey
            ? [[normalizedStateKey, normalizedOptionKey]]
            : [];
        }
      )
    ),
    bookletStateOverrides: Object.fromEntries(
      Object.entries(testRun.bookletStateOverrides ?? {}).flatMap(
        ([stateKey, optionKey]) => {
          const normalizedStateKey = stateKey.trim();
          const normalizedOptionKey = String(optionKey ?? "").trim();
          return normalizedStateKey && normalizedOptionKey
            ? [[normalizedStateKey, normalizedOptionKey]]
            : [];
        }
      )
    ),
    unitResponses: testRun.unitResponses ?? {},
    sharedParameters: normalizeVeronaSharedParameters(testRun.sharedParameters),
    unlockedTestletKeys: Array.isArray(testRun.unlockedTestletKeys)
      ? [...new Set(testRun.unlockedTestletKeys.filter(Boolean))]
      : [],
    monitorNavigationUnlocked: testRun.monitorNavigationUnlocked === true,
    testletTimers,
    lockedTestletKeys: Array.isArray(testRun.lockedTestletKeys)
      ? [...new Set(testRun.lockedTestletKeys.filter(Boolean))]
      : [],
    lockedUnitKeys: Array.isArray(testRun.lockedUnitKeys)
      ? [...new Set(testRun.lockedUnitKeys.filter(Boolean))]
      : []
  };
};

export const normalizeParticipantExecutionMode = (
  value: unknown
): ParticipantExecutionMode =>
  typeof value === "string" &&
  participantExecutionModes.includes(value as ParticipantExecutionMode)
    ? (value as ParticipantExecutionMode)
    : defaultParticipantExecutionMode;

export const resolveParticipantExecutionMode = (
  value: unknown
): ParticipantExecutionModeDefinition =>
  participantExecutionModeDefinitions[normalizeParticipantExecutionMode(value)];
