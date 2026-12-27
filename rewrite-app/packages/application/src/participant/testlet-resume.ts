import type {
  ParticipantTestLog,
  ParticipantTestLogEntryInput,
  TestRun,
  WorkspaceActivityEvent
} from "@testcenter-rewrite-app/domain";
import { timingSafeEqual } from "node:crypto";
import { FirstSliceError } from "../first-slice-error.js";
import type { FirstSliceRepository } from "../ports/repository-contracts.js";
import type { ParticipantRuntimePort } from "../ports/participant-contracts.js";
import { normalizeTestRun, resolveParticipantExecutionMode } from "../participant-run-projection.js";
import { resolveBookletNavigationState } from "./booklet-navigation.js";
import { normalizeTestRunId } from "./delivery-input.js";
import type { ParticipantLogBuilder } from "./participant-log-builder.js";
import {
  requireParticipantTestRunNotMonitorPaused,
  requireParticipantTestRunUnlocked
} from "./run-access.js";
import { resumeParticipantControllerRun } from "./run-command.js";
import type { RunMutations } from "./run-mutations.js";
import { participantCurrentTestletCodeGate } from "./testlet-access.js";
import {
  activateCurrentTestletTimer,
  buildTestletTimeLeftTestStateEntry,
  testletTimerStateChanged
} from "./testlet-timer.js";
import type { WorkspaceActivity } from "../workspace-activity.js";

export type TestletResumeDependencies = {
  repository: Pick<FirstSliceRepository, "getTestRunById">;
  buildWorkspaceActivity: WorkspaceActivity["buildWorkspaceActivity"];
  buildParticipantTestLogs: ParticipantLogBuilder["buildParticipantTestLogs"];
  mutateRuntimeRun: RunMutations["mutateRuntimeRun"];
};

type TestletResume = Pick<ParticipantRuntimePort, "unlockTestlet" | "resumeRun">;

export function createTestletResume(dependencies: TestletResumeDependencies): TestletResume {
  const {
    repository,
    buildWorkspaceActivity,
    buildParticipantTestLogs,
    mutateRuntimeRun
  } = dependencies;

  return {
    async unlockTestlet(input) {
      const testRunId = normalizeTestRunId(input.testRunId);
      const testletKey = String(input.testletKey ?? "").trim();
      if (!testletKey) {
        throw new FirstSliceError(
          400,
          "testlet_key_required",
          "testletKey is required."
        );
      }
      if (typeof input.code !== "string" || !input.code.trim()) {
        throw new FirstSliceError(
          400,
          "testlet_unlock_code_required",
          "A block unlock code is required."
        );
      }
      const storedTestRun = await repository.getTestRunById(testRunId);
      if (!storedTestRun) {
        throw new FirstSliceError(
          404,
          "test_run_not_found",
          `Test run '${testRunId}' was not found.`
        );
      }
      const result = await mutateRuntimeRun(storedTestRun, ({ context, testRun, contentRelease, timestamp, reconcileTimers }) => {
        const testLogs: ParticipantTestLog[] = [];
        const activityEvents: WorkspaceActivityEvent[] = [];
        requireParticipantTestRunUnlocked(testRun);
        requireParticipantTestRunNotMonitorPaused(testRun);
        if (testRun.status === "completed") {
          throw new FirstSliceError(
            409,
            "test_run_already_completed",
            `Test run '${testRunId}' is already completed.`
          );
        }
        const booklet = contentRelease.runtimeSnapshot.bookletEntries.find(
          candidate => candidate.bookletKey === testRun.bookletKey
        );
        const testlet = booklet?.testletEntries?.find(
          candidate => candidate.testletKey === testletKey
        );
        const expectedCode = testlet?.restrictions?.codeToEnter?.code;
        if (!testlet || !expectedCode) {
          throw new FirstSliceError(
            404,
            "testlet_code_gate_not_found",
            `Block '${testletKey}' has no code gate in booklet '${testRun.bookletKey}'.`
          );
        }
        if (testRun.unlockedTestletKeys?.includes(testletKey)) {
          return null;
        }
        const navigation = resolveBookletNavigationState(contentRelease, testRun);
        const currentGate = participantCurrentTestletCodeGate(booklet, testRun);
        if (navigation.nextTestletGate?.testletKey !== testletKey) {
          throw new FirstSliceError(
            409,
            "testlet_code_gate_not_reachable",
            `Block '${testletKey}' is not the next reachable code gate for run '${testRunId}'.`
          );
        }
        // The original participant dialog normalizes letters to uppercase while
        // imported booklet codes may use mixed case. Compare the normalized
        // forms so the UI behavior does not invalidate otherwise compatible
        // source packages.
        const expectedCodeBuffer = Buffer.from(expectedCode.toUpperCase(), "utf8");
        const providedCodeBuffer = Buffer.from(
          input.code.trim().toUpperCase(),
          "utf8"
        );
        if (
          expectedCodeBuffer.length !== providedCodeBuffer.length ||
          !timingSafeEqual(expectedCodeBuffer, providedCodeBuffer)
        ) {
          throw new FirstSliceError(
            403,
            "testlet_unlock_code_invalid",
            "The block unlock code is invalid."
          );
        }
        const unlockedRun = normalizeTestRun({
          ...testRun,
          unlockedTestletKeys: [
            ...(testRun.unlockedTestletKeys ?? []),
            testletKey
          ],
          updatedAt: timestamp
        });
        const navigationAfterUnlock = resolveBookletNavigationState(
          contentRelease,
          unlockedRun
        );
        const updatedRun: TestRun = {
          ...unlockedRun,
          ...(!currentGate && navigationAfterUnlock.nextTestletGate == null &&
            navigationAfterUnlock.forwardDeniedReasons.length === 0 &&
            navigation.nextUnitKey
            ? { currentUnitKey: navigation.nextUnitKey }
            : {})
        };
        const executionMode = resolveParticipantExecutionMode(
          updatedRun.executionMode
        );
        if (executionMode.saveResponses) {
          const testStateEntries: ParticipantTestLogEntryInput[] = [{
            key: "TESTLETS_CLEARED_CODE",
            timeStamp: Date.parse(timestamp),
            content: JSON.stringify(updatedRun.unlockedTestletKeys ?? [])
          }];
          if (updatedRun.currentUnitKey !== testRun.currentUnitKey) {
            testStateEntries.push({
              key: "CURRENT_UNIT_ID",
              timeStamp: Date.parse(timestamp),
              content: updatedRun.currentUnitKey ?? ""
            });
          }
          testLogs.push(...buildParticipantTestLogs({
            testRun: updatedRun,
            batches: [{
              entries: testStateEntries
            }]
          }));
        }
        const effectiveRun = reconcileTimers(currentGate
          ? activateCurrentTestletTimer(contentRelease, updatedRun, timestamp, true).testRun
          : updatedRun);
        activityEvents.push(buildWorkspaceActivity({
          tenantId: effectiveRun.tenantId,
          workspaceId: effectiveRun.workspaceId,
          eventType: "testlet_unlocked",
          subjectType: "test_run",
          subjectId: effectiveRun.testRunId,
          summary: `Block '${testletKey}' unlocked for run '${effectiveRun.testRunId}'.`,
          details: {
            testletKey,
            participantSessionId: effectiveRun.participantSessionId,
            currentUnitKey: effectiveRun.currentUnitKey
          }
        }));
        return { testRun: effectiveRun, testLogs, activityEvents };
      });
      return result.testRun;
    },
    async resumeRun(input) {
      const testRunId = normalizeTestRunId(input.testRunId);
      const storedTestRun = await repository.getTestRunById(testRunId);

      if (!storedTestRun) {
        throw new FirstSliceError(
          404,
          "test_run_not_found",
          `Test run '${testRunId}' was not found.`
        );
      }

      const result = await mutateRuntimeRun(storedTestRun, ({ context, testRun, contentRelease, timestamp, reconcileTimers }) => {
        const testLogs: ParticipantTestLog[] = [];
        const activityEvents: WorkspaceActivityEvent[] = [];
        requireParticipantTestRunUnlocked(testRun);
        if (testRun.status === "completed") {
          throw new FirstSliceError(
            409,
            "test_run_already_completed",
            `Test run '${testRunId}' is already completed.`
          );
        }

        if (testRun.status === "running") {
          return null;
        }

        requireParticipantTestRunNotMonitorPaused(testRun);

        const resumedRun = resumeParticipantControllerRun(contentRelease, testRun, timestamp).testRun;
        if (resolveParticipantExecutionMode(testRun.executionMode).saveResponses) {
          const resumedStateEntries: ParticipantTestLogEntryInput[] = [{
            key: "CONTROLLER",
            timeStamp: Date.parse(timestamp),
            content: "RUNNING"
          }];
          if (testletTimerStateChanged(testRun, resumedRun)) {
            resumedStateEntries.unshift(
              buildTestletTimeLeftTestStateEntry(resumedRun, timestamp)
            );
          }
          testLogs.push(...buildParticipantTestLogs({
            testRun: resumedRun,
            batches: [{
              entries: resumedStateEntries
            }]
          }));
        }
        const effectiveRun = reconcileTimers(resumedRun);
        activityEvents.push(buildWorkspaceActivity({
          tenantId: effectiveRun.tenantId,
          workspaceId: effectiveRun.workspaceId,
          eventType: "test_run_resumed",
          subjectType: "test_run",
          subjectId: effectiveRun.testRunId,
          summary: `Run '${effectiveRun.testRunId}' resumed.`,
          details: {
            currentUnitKey: effectiveRun.currentUnitKey
          }
        }));
        return { testRun: effectiveRun, testLogs, activityEvents, controllerEntryActive: true,
          participantSession: { ...context.participantSession, status: "launched" } };
      });
      return result.testRun;
    }
  };
}
