import type { ParticipantTestLogEntryInput } from "@testcenter-rewrite-app/domain";
import { normalizeZipEntryPath } from "../archive/archive-input.js";
import { FirstSliceError } from "../first-slice-error.js";
import type { FirstSliceRepository } from "../ports/repository-contracts.js";
import type { ParticipantRuntimePort } from "../ports/participant-contracts.js";
import { resolveParticipantExecutionMode } from "../participant-run-projection.js";
import { usesBrowserControllerLifecycle } from "./controller-lifecycle.js";
import { normalizeParticipantSessionId } from "./delivery-input.js";
import type { ParticipantLaunch } from "./participant-launch.js";
import type { ParticipantLogBuilder } from "./participant-log-builder.js";
import type { ParticipantSessions } from "./participant-sessions.js";
import { normalizeOptionalRuntimeBookletKey } from "./progress-input.js";
import { resumeParticipantControllerRun } from "./run-command.js";
import type { SerializeTestRunMutation } from "./run-mutation-queue.js";
import type { RunMutations } from "./run-mutations.js";
import { resetNonSavingTestRunForEntry } from "./run-reentry.js";
import {
  buildTestletTimeLeftTestStateEntry,
  testletTimerStateChanged
} from "./testlet-timer.js";
import { decodePersistedSourceDocument } from "../source/source-document.js";
import type { projectOriginalWorkspaceFile } from "../source/workspace-file-projection.js";
import type { WorkspaceActivity } from "../workspace-activity.js";
import { selectCurrentWorkspaceFiles } from "../workspace-file-catalog.js";

export type ParticipantStartDependencies = {
  repository: Pick<FirstSliceRepository,
    | "listSourcePackagesByWorkspace"
    | "listTestRunsByParticipantSessionId"
    | "listWorkspaceActivityEventsByWorkspace"
  >;
  projectWorkspaceFile: typeof projectOriginalWorkspaceFile;
  serializeTestRunMutation: SerializeTestRunMutation;
  buildWorkspaceActivity: WorkspaceActivity["buildWorkspaceActivity"];
  buildParticipantTestLogs: ParticipantLogBuilder["buildParticipantTestLogs"];
  requireParticipantContentRelease: ParticipantSessions["requireParticipantContentRelease"];
  requireAccessibleParticipantSession: ParticipantSessions["requireAccessibleParticipantSession"];
  mutateRuntimeRun: RunMutations["mutateRuntimeRun"];
  launchParticipantRun: ParticipantLaunch["launchParticipantRun"];
};

type ParticipantStart = Pick<ParticipantRuntimePort, "getResource" | "launch" | "resumeSession">;

export function createParticipantStart(dependencies: ParticipantStartDependencies): ParticipantStart {
  const {
    repository,
    projectWorkspaceFile,
    serializeTestRunMutation,
    buildWorkspaceActivity,
    buildParticipantTestLogs,
    requireParticipantContentRelease,
    requireAccessibleParticipantSession,
    mutateRuntimeRun,
    launchParticipantRun
  } = dependencies;

  return {
    async getResource(input) {
      const participantSessionId = normalizeParticipantSessionId(
        input.participantSessionId
      );
      const participantSession = await requireAccessibleParticipantSession(
        participantSessionId
      );
      const requestedPath = String(input.resourcePath ?? "")
        .trim()
        .replace(/^\/+/, "")
        .replace(/\\/g, "/");
      const resourcePath = normalizeZipEntryPath(requestedPath);
      if (!resourcePath || resourcePath !== requestedPath) {
        throw new FirstSliceError(
          400,
          "participant_resource_path_invalid",
          "Participant resource path is invalid."
        );
      }
      const contentRelease = await requireParticipantContentRelease(participantSession);
      if (contentRelease.runtimeSnapshot.workspaceFilePublication) {
        const [sources, events] = await Promise.all([
          repository.listSourcePackagesByWorkspace(participantSession.tenantId,participantSession.workspaceId),
          repository.listWorkspaceActivityEventsByWorkspace(participantSession.tenantId,participantSession.workspaceId)
        ]);
        const source = selectCurrentWorkspaceFiles(sources,events).find(value => value.status !== 'rejected' &&
          value.fileName.startsWith('Resource/') && projectWorkspaceFile(value).fileType === 'Resource' &&
          [value.fileName, value.fileName.replace(/^Resource\//,'')].some(name => name.toLowerCase() === resourcePath.toLowerCase()));
        const decoded = source ? decodePersistedSourceDocument(source) : null;
        if (decoded) return {resourcePath,mediaType:decoded.mediaType,dataBase64:decoded.bytes.toString('base64')};
      }
      const resourceEntry = contentRelease.runtimeSnapshot.resourceEntries?.find(
        entry => entry.resourcePath.toLowerCase() === resourcePath.toLowerCase()
      );
      if (!resourceEntry) {
        throw new FirstSliceError(
          404,
          "participant_resource_not_found",
          `Participant resource '${resourcePath}' was not found.`
        );
      }
      return resourceEntry;
    },
    async launch(input) { return launchParticipantRun(input); },
    async resumeSession(input) {
      const browserControllerLifecycle = usesBrowserControllerLifecycle(input.controllerLifecycle);
      const participantSessionId = normalizeParticipantSessionId(
        input.participantSessionId
      );
      const participantSession = await requireAccessibleParticipantSession(
        participantSessionId
      );
      const requestedBookletKey = normalizeOptionalRuntimeBookletKey(
        input.bookletKey
      );
      const previousRuns = await repository.listTestRunsByParticipantSessionId(
        participantSession.participantSessionId
      );
      // Use launch's exact assignment resolution and authorization for both
      // new and existing entries; never choose an arbitrary open sibling.
      const selectedRun = await launchParticipantRun({ participantSessionId, bookletKey: requestedBookletKey, controllerLifecycle: input.controllerLifecycle }, true);
      if (!previousRuns.some(run => run.testRunId === selectedRun.testRunId)) return selectedRun;
      return serializeTestRunMutation(selectedRun.testRunId, async () => {
        const result = await mutateRuntimeRun(selectedRun, ({ context, testRun, contentRelease, timestamp, reconcileTimers }) => {
          if (testRun.status === "paused" && testRun.pauseSource === "monitor") return null;
          const executionMode = resolveParticipantExecutionMode(testRun.executionMode ?? context.participantSession.executionMode);
          if (!executionMode.saveResponses) {
            const booklet = contentRelease.runtimeSnapshot.bookletEntries.find(candidate => candidate.bookletKey === testRun.bookletKey);
            const resetRun = resetNonSavingTestRunForEntry({ booklet, testRun, timestamp });
            const changed = testRun.status !== resetRun.status || testRun.completedAt !== resetRun.completedAt ||
              testRun.currentUnitKey !== resetRun.currentUnitKey || Object.keys(testRun.unitResponses).length > 0 || testRun.locked ||
              testRun.monitorNavigationUnlocked || JSON.stringify(testRun.unlockedTestletKeys ?? []) !== JSON.stringify(resetRun.unlockedTestletKeys ?? []) ||
              Object.keys(testRun.testletTimers ?? {}).length > 0 || (testRun.lockedTestletKeys ?? []).length > 0 ||
              (testRun.lockedUnitKeys ?? []).length > 0 || JSON.stringify(testRun.bookletStates ?? {}) !== JSON.stringify(resetRun.bookletStates ?? {});
            return changed ? { testRun: resetRun } : null;
          }
          if (testRun.status !== "paused") return null;
          const resumedRun = resumeParticipantControllerRun(contentRelease, testRun, timestamp).testRun;
          const entries: ParticipantTestLogEntryInput[] = browserControllerLifecycle ? [] : [{ key: "CONTROLLER", timeStamp: Date.parse(timestamp), content: "RUNNING" }];
          if (testletTimerStateChanged(testRun, resumedRun)) entries.unshift(buildTestletTimeLeftTestStateEntry(resumedRun, timestamp));
          const testLogs = buildParticipantTestLogs({ testRun: resumedRun, batches: [{ entries }] });
          const effectiveRun = reconcileTimers(resumedRun);
          return { testRun: effectiveRun, testLogs, activityEvents: [buildWorkspaceActivity({
            tenantId: effectiveRun.tenantId, workspaceId: effectiveRun.workspaceId, eventType: "participant_session_resumed",
            subjectType: "test_run", subjectId: effectiveRun.testRunId,
            summary: `Participant session '${context.participantSession.participantSessionId}' resumed an existing run.`,
            details: { participantSessionId: context.participantSession.participantSessionId, currentUnitKey: effectiveRun.currentUnitKey }
          })] };
        }, { reconcileBefore: false, activateController: true });
        return result.testRun;
      });
    }
  };
}
