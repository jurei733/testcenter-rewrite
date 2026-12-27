import type { ParticipantTestLog, WorkspaceActivityEvent } from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "../first-slice-error.js";
import type { FirstSliceRepository } from "../ports/repository-contracts.js";
import type { ParticipantRuntimePort } from "../ports/participant-contracts.js";
import { resolveParticipantExecutionMode } from "../participant-run-projection.js";
import {
  buildBookletStatesTestStateEntry,
  withEvaluatedBookletStates
} from "./booklet-evaluation.js";
import { normalizeTestRunId } from "./delivery-input.js";
import type { ParticipantLogBuilder } from "./participant-log-builder.js";
import {
  requireParticipantTestRunNotMonitorPaused,
  requireParticipantTestRunUnlocked
} from "./run-access.js";
import type { RunMutations } from "./run-mutations.js";
import type { WorkspaceActivity } from "../workspace-activity.js";

export type AdaptiveStateDependencies = {
  repository: Pick<FirstSliceRepository, "getTestRunById">;
  buildWorkspaceActivity: WorkspaceActivity["buildWorkspaceActivity"];
  buildParticipantTestLogs: ParticipantLogBuilder["buildParticipantTestLogs"];
  mutateRuntimeRun: RunMutations["mutateRuntimeRun"];
};

type AdaptiveState = Pick<ParticipantRuntimePort, "selectAdaptiveState">;

export function createAdaptiveState(dependencies: AdaptiveStateDependencies): AdaptiveState {
  const {
    repository,
    buildWorkspaceActivity,
    buildParticipantTestLogs,
    mutateRuntimeRun
  } = dependencies;

  return {
    async selectAdaptiveState(input) {
      const testRunId = normalizeTestRunId(input.testRunId);
      const storedTestRun = await repository.getTestRunById(testRunId);
      if (!storedTestRun) {
        throw new FirstSliceError(
          404,
          "test_run_not_found",
          `Test run '${testRunId}' was not found.`
        );
      }
      const result = await mutateRuntimeRun(storedTestRun, ({ context, testRun, contentRelease, timestamp }) => {
        const testLogs: ParticipantTestLog[] = [];
        const activityEvents: WorkspaceActivityEvent[] = [];
        requireParticipantTestRunUnlocked(testRun);
        requireParticipantTestRunNotMonitorPaused(testRun);
        const participantSession = context.participantSession;
        const executionMode = resolveParticipantExecutionMode(
          testRun.executionMode ?? participantSession.executionMode
        );
        if (!executionMode.canChangeStateOptions) {
          throw new FirstSliceError(
            403,
            "participant_state_option_change_not_allowed",
            `Execution mode '${executionMode.mode}' does not allow adaptive state choices.`
          );
        }
        if (testRun.status === "completed") {
          throw new FirstSliceError(
            409,
            "test_run_already_completed",
            `Test run '${testRunId}' is already completed.`
          );
        }
        const stateKey = String(input.stateKey ?? "").trim();
        if (!stateKey) {
          throw new FirstSliceError(
            400,
            "participant_state_key_required",
            "stateKey is required."
          );
        }
        const optionKey = String(input.optionKey ?? "").trim();
        if (!optionKey) {
          throw new FirstSliceError(
            400,
            "participant_state_option_key_required",
            "optionKey is required."
          );
        }

        const booklet = contentRelease.runtimeSnapshot.bookletEntries.find(
          candidate => candidate.bookletKey === testRun.bookletKey
        );
        const state = booklet?.stateEntries?.find(
          candidate => candidate.stateKey === stateKey
        );
        if (!state) {
          throw new FirstSliceError(
            404,
            "participant_adaptive_state_not_found",
            `Adaptive state '${stateKey}' was not found in booklet '${testRun.bookletKey}'.`
          );
        }
        if (!state.options.some(option => option.optionKey === optionKey)) {
          throw new FirstSliceError(
            400,
            "participant_adaptive_state_option_invalid",
            `Option '${optionKey}' is not valid for adaptive state '${stateKey}'.`
          );
        }
        const updatedRun = withEvaluatedBookletStates(booklet, {
          ...testRun,
          bookletStateOverrides: {
            ...(testRun.bookletStateOverrides ?? {}),
            [stateKey]: optionKey
          },
          updatedAt: timestamp
        });
        if (
          executionMode.saveResponses &&
          Object.keys(updatedRun.bookletStates ?? {}).length > 0
        ) {
          testLogs.push(...buildParticipantTestLogs({
            testRun: updatedRun,
            batches: [{
              entries: [
                buildBookletStatesTestStateEntry(updatedRun, timestamp)
              ]
            }]
          }));
        }
        activityEvents.push(buildWorkspaceActivity({
          tenantId: updatedRun.tenantId,
          workspaceId: updatedRun.workspaceId,
          eventType: "test_run_progress_saved",
          actorId: participantSession.loginKey,
          subjectType: "test_run",
          subjectId: updatedRun.testRunId,
          summary: `Participant selected adaptive state '${stateKey}=${optionKey}'.`,
          details: {
            participantSessionId: updatedRun.participantSessionId,
            stateKey,
            optionKey,
            participantStateOverride: true
          }
        }));
        return { testRun: updatedRun, testLogs, activityEvents };
      }, { reconcileBefore: false });
      return result.testRun;
    }
  };
}
