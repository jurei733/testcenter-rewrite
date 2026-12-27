import type {
  ContentRelease,
  ParticipantRosterEntry,
  ParticipantSession,
  ParticipantTestLog,
  ParticipantTestLogEntryInput,
  TestRun,
  WorkspaceActivityEvent
} from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "../first-slice-error.js";
import type { FirstSliceRepository } from "../ports/repository-contracts.js";
import {
  ParticipantControllerActivationError,
  prepareParticipantControllerActivation
} from "../participant-controller-activation.js";
import type { ParticipantLogBuilder } from "./participant-log-builder.js";
import {
  ParticipantResponseTypeError,
  withOrderedParticipantResponse
} from "../participant-response-persistence.js";
import type {
  ParticipantRunMutationContext,
  ParticipantRunMutationEffect,
  ParticipantRunMutationResult
} from "../participant-run-mutation.js";
import { normalizeTestRun, resolveParticipantExecutionMode } from "../participant-run-projection.js";
import { requireParticipantSession } from "../participant-scope.js";
import {
  hasCompleteBookletStatesSnapshot,
  withEvaluatedBookletStates
} from "./booklet-evaluation.js";
import { buildParticipantRuntimeBooklets } from "./participant-booklets.js";
import { findParticipantRosterEntryByLoginKey } from "./participant-lookup.js";
import { assertParticipantAccessWindow } from "./participant-window.js";
import { reconcileExpiredTestletTimers } from "./testlet-expiry.js";
import {
  activateCurrentTestletTimer,
  buildTestletTimeLeftTestStateEntry
} from "./testlet-timer.js";
import type { RuntimeReleases } from "./runtime-releases.js";
import type { WorkspaceActivity } from "../workspace-activity.js";

type RunMutationsDependencies = {
  repository: Pick<FirstSliceRepository,
    | "getContentReleaseById"
    | "getParticipantSessionById"
    | "listParticipantRosterEntriesByWorkspace"
    | "mutateParticipantRun"
  >;
  now: () => string;
  requireRuntimeContentRelease: RuntimeReleases["requireRuntimeContentRelease"];
  buildParticipantTestLogs: ParticipantLogBuilder["buildParticipantTestLogs"];
  buildWorkspaceActivity: WorkspaceActivity["buildWorkspaceActivity"];
};

export function createRunMutations(dependencies: RunMutationsDependencies) {
  const {
    repository,
    now,
    requireRuntimeContentRelease,
    buildParticipantTestLogs,
    buildWorkspaceActivity
  } = dependencies;

  const prepareEffectiveTestletTimerState = (input: {
    contentRelease: ContentRelease;
    context: ParticipantRunMutationContext;
    participantRosterEntry: ParticipantRosterEntry | null;
    timestamp: string;
  }): { effect: ParticipantRunMutationEffect; changed: boolean } => {
    const { context, timestamp, contentRelease } = input;
    const normalizedRun = normalizeTestRun(context.testRun);
    const executionMode = resolveParticipantExecutionMode(normalizedRun.executionMode);
    const reconciled = reconcileExpiredTestletTimers(contentRelease, normalizedRun, timestamp, executionMode.forceTimeRestrictions);
    const activated = activateCurrentTestletTimer(contentRelease, reconciled.testRun, timestamp);
    const changed = activated.testRun !== normalizedRun || reconciled.expiredTestletKeys.length > 0 || activated.startedTestletKey != null;
    // Legacy identity defaults are projections, not changes to an existing Run's identity.
    const effectiveRun = { ...activated.testRun, executionMode: context.testRun.executionMode,
      bookletAssignmentKey: context.testRun.bookletAssignmentKey };
    const testLogs: ParticipantTestLog[] = [];
    const activityEvents: WorkspaceActivityEvent[] = [];
    if (executionMode.saveResponses && (reconciled.expiredTestletKeys.length > 0 || activated.startedTestletKey)) {
      const entries: ParticipantTestLogEntryInput[] = [];
      if (reconciled.expiredTestletKeys.length > 0) entries.push(buildTestletTimeLeftTestStateEntry(reconciled.testRun, timestamp));
      if (activated.startedTestletKey) entries.push(buildTestletTimeLeftTestStateEntry(effectiveRun, timestamp));
      testLogs.push(...buildParticipantTestLogs({ testRun: effectiveRun, batches: [{ entries }] }));
    }
    if (activated.startedTestletKey) {
      const testletKey = activated.startedTestletKey;
      const timer = effectiveRun.testletTimers?.[testletKey];
      activityEvents.push(buildWorkspaceActivity({ tenantId: effectiveRun.tenantId, workspaceId: effectiveRun.workspaceId,
        eventType: "testlet_timer_started", subjectType: "test_run", subjectId: effectiveRun.testRunId,
        summary: `Timed block '${testletKey}' started for run '${effectiveRun.testRunId}'.`,
        details: { testletKey, durationSeconds: timer?.durationSeconds ?? null, expiresAt: timer?.expiresAt ?? null, currentUnitKey: effectiveRun.currentUnitKey } }));
    }
    for (const testletKey of reconciled.expiredTestletKeys) activityEvents.push(buildWorkspaceActivity({
      tenantId: effectiveRun.tenantId, workspaceId: effectiveRun.workspaceId, eventType: "testlet_timer_expired",
      subjectType: "test_run", subjectId: effectiveRun.testRunId,
      summary: `Timed block '${testletKey}' expired for run '${effectiveRun.testRunId}'.`,
      details: { testletKey, currentUnitKey: effectiveRun.currentUnitKey, runStatus: effectiveRun.status }
    }));
    let participantSession: ParticipantSession | undefined;
    if (context.testRun.status !== "completed" && effectiveRun.status === "completed") {
      const parent = context.participantSession;
      const testRuns = context.testRuns.map(run => normalizeTestRun(run.testRunId === effectiveRun.testRunId ? effectiveRun : run));
      const hasUnfinishedBooklet = buildParticipantRuntimeBooklets({ contentRelease, participantRosterEntry: input.participantRosterEntry,
        participantCode: parent.participantCode, testRuns }).some(booklet => booklet.status !== "completed");
      participantSession = { ...parent, status: hasUnfinishedBooklet ? "signed_in" : "closed" };
      activityEvents.push(buildWorkspaceActivity({ tenantId: effectiveRun.tenantId, workspaceId: effectiveRun.workspaceId,
        eventType: "test_run_completed", subjectType: "test_run", subjectId: effectiveRun.testRunId,
        summary: `Run '${effectiveRun.testRunId}' completed after its final timed block expired.`,
        details: { completedAt: effectiveRun.completedAt, reason: "testlet_timer_expired" } }));
    }
    return { changed, effect: { testRun: effectiveRun, testLogs, activityEvents, ...(participantSession ? { participantSession } : {}) } };
  };

  const persistEffectiveTestletTimerState = async (input: {
    contentRelease: ContentRelease;
    testRun: TestRun;
    timestamp: string;
    ensureBookletStates?: boolean;
  }): Promise<TestRun> => {
    const parent = await requireParticipantSession(repository, input.testRun.participantSessionId);
    const participantRosterEntry = await findParticipantRosterEntryByLoginKey(repository, parent.tenantId, parent.workspaceId, parent.loginKey);
    const result = await repository.mutateParticipantRun(input.testRun, context => {
      const prepared = prepareEffectiveTestletTimerState({ ...input, context, participantRosterEntry });
      const booklet = input.contentRelease.runtimeSnapshot.bookletEntries.find(booklet => booklet.bookletKey === context.testRun.bookletKey);
      const needsBookletStates = input.ensureBookletStates && !hasCompleteBookletStatesSnapshot(booklet, prepared.effect.testRun);
      if (needsBookletStates) prepared.effect.testRun = withEvaluatedBookletStates(booklet, prepared.effect.testRun);
      return prepared.changed || needsBookletStates ? prepared.effect : null;
    });
    if (!result) throw new FirstSliceError(409, "test_run_scope_changed", "The selected Run no longer belongs to its participant scope.");
    return normalizeTestRun(result.testRun);
  };

  type RuntimeRunProjection = Omit<ParticipantRunMutationEffect, "testLogs" | "activityEvents"> & {
    testLogs?: ParticipantTestLog[];
    activityEvents?: WorkspaceActivityEvent[];
  };

  const orderedParticipantResponse = (input: Parameters<typeof withOrderedParticipantResponse>[0]): TestRun => {
    try { return withOrderedParticipantResponse(input); }
    catch (error) {
      if (error instanceof ParticipantResponseTypeError) throw new FirstSliceError(400, "participant_response_type_invalid", error.message);
      if (error instanceof RangeError) throw new FirstSliceError(400, "participant_response_timestamps_invalid", error.message);
      throw error;
    }
  };

  const projectCompletedParticipantSession = (input: {
    context: ParticipantRunMutationContext;
    contentRelease: ContentRelease;
    participantRosterEntry: ParticipantRosterEntry | null;
    testRun: TestRun;
  }): ParticipantSession => {
    const parent = input.context.participantSession;
    const testRuns = input.context.testRuns.map(run => normalizeTestRun(run.testRunId === input.testRun.testRunId ? input.testRun : run));
    const unfinished = buildParticipantRuntimeBooklets({ contentRelease: input.contentRelease,
      participantRosterEntry: input.participantRosterEntry, participantCode: parent.participantCode, testRuns })
      .some(booklet => booklet.status !== "completed");
    return { ...parent, status: unfinished || input.contentRelease.runtimeSnapshot.workspaceFilePublication ? "signed_in" : "closed" };
  };

  const mutateRuntimeRun = async (
    storedRun: TestRun,
    project: (input: {
      context: ParticipantRunMutationContext;
      testRun: TestRun;
      contentRelease: ContentRelease;
      participantRosterEntry: ParticipantRosterEntry | null;
      timestamp: string;
      reconcileTimers: (testRun: TestRun) => TestRun;
    }) => RuntimeRunProjection | null,
    options: { reconcileBefore?: boolean; activateController?: boolean; participantAccess?: boolean } = {}
  ): Promise<ParticipantRunMutationResult> => {
    const parent = await requireParticipantSession(repository, storedRun.participantSessionId);
    const contentRelease = await requireRuntimeContentRelease(repository, storedRun.contentReleaseId);
    const participantRosterEntry = await findParticipantRosterEntryByLoginKey(repository, parent.tenantId, parent.workspaceId, parent.loginKey);
    let completionError: unknown;
    let result: ParticipantRunMutationResult | null;
    try {
      result = await repository.mutateParticipantRun(storedRun, context => {
        const timestamp = now();
        if (options.participantAccess !== false) assertParticipantAccessWindow(participantRosterEntry, timestamp, context.participantSession.validUntil);
        const activation = options.activateController ? prepareParticipantControllerActivation({ ...context.testRun, activatedAt: timestamp }, context.participantSession, context.testRun) : null;
        const compatibleRun = (run: TestRun): TestRun => ({ ...run, executionMode: context.testRun.executionMode,
          bookletAssignmentKey: context.testRun.bookletAssignmentKey });
        const before = options.reconcileBefore === false
          ? { changed: false, effect: { testRun: context.testRun, testLogs: [], activityEvents: [] } as ParticipantRunMutationEffect }
          : prepareEffectiveTestletTimerState({ contentRelease, context, participantRosterEntry, timestamp });
        const timerEffects = [before.effect];
        let timerChanged = before.changed;
        const reconcileTimers = (run: TestRun): TestRun => {
          const prepared = prepareEffectiveTestletTimerState({ contentRelease, context: { ...context, testRun: compatibleRun(run) }, participantRosterEntry, timestamp });
          timerEffects.push(prepared.effect); timerChanged ||= prepared.changed;
          return normalizeTestRun(prepared.effect.testRun);
        };
        let projected: RuntimeRunProjection | null;
        try { projected = project({ context, testRun: normalizeTestRun(before.effect.testRun), contentRelease, participantRosterEntry, timestamp, reconcileTimers }); }
        catch (error) {
          // An elapsed final timer still completes durably when the requested
          // operation rejects the now-completed Run.
          if (!before.changed || before.effect.testRun.status !== "completed") throw error;
          completionError = error; projected = null;
        }
        if (!projected && !timerChanged && !activation?.activated && !activation?.entryChanged) return null;
        const participantSession = [...timerEffects].reverse().find(effect => effect.participantSession)?.participantSession ??
          projected?.participantSession ?? (activation?.activated ? activation.participantSession : undefined);
        return { testRun: projected || timerChanged ? compatibleRun(projected?.testRun ?? timerEffects.at(-1)!.testRun) : context.testRun,
          testLogs: [...timerEffects.flatMap(effect => effect.testLogs), ...(projected?.testLogs ?? [])],
          activityEvents: [...timerEffects.flatMap(effect => effect.activityEvents), ...(projected?.activityEvents ?? [])],
          ...(projected?.controllerEntryActive !== undefined ? { controllerEntryActive: projected.controllerEntryActive } :
            activation ? { controllerEntryActive: true } : {}),
          ...(activation ? {originalResultOpenedAt: timestamp} : {}),
          ...(projected?.originalResultModifiedAt !== undefined ? {originalResultModifiedAt: projected.originalResultModifiedAt} : {}),
          ...(participantSession ? { participantSession } : {}), ...(projected?.commandInput ? { commandInput: projected.commandInput } : {}) };
      });
    } catch (error) {
      if (error instanceof ParticipantControllerActivationError) throw new FirstSliceError(error.statusCode, error.errorCode, error.message);
      throw error;
    }
    if (!result) throw new FirstSliceError(409, "test_run_scope_changed", "The selected Run no longer belongs to its participant scope.");
    if (completionError) throw completionError;
    return { ...result, testRun: { ...normalizeTestRun(result.testRun),
      executionMode: result.testRun.executionMode, bookletAssignmentKey: result.testRun.bookletAssignmentKey } };
  };

  return {
    prepareEffectiveTestletTimerState,
    persistEffectiveTestletTimerState,
    orderedParticipantResponse,
    projectCompletedParticipantSession,
    mutateRuntimeRun
  };
}

export type RunMutations = ReturnType<typeof createRunMutations>;
