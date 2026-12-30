import type {
  ParticipantTestLogEntryInput,
  TestRun,
  WorkspaceActivityEvent
} from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "../first-slice-error.js";
import type { FirstSliceRepository } from "../ports/repository-contracts.js";
import type { FirstSliceServices } from "../ports/service-contracts.js";
import {
  originalParticipantGroupKeysEqual as sameOriginalTestName
} from "../original-participant-group.js";
import {
  ParticipantControllerActivationError,
  prepareParticipantControllerActivation
} from "../participant-controller-activation.js";
import type { ParticipantRunMutationContext } from "../participant-run-mutation.js";
import { normalizeTestRun, resolveParticipantExecutionMode } from "../participant-run-projection.js";
import type { ParticipantSessions } from "./participant-sessions.js";
import {
  buildBookletStatesTestStateEntry,
  withEvaluatedBookletStates
} from "./booklet-evaluation.js";
import { usesBrowserControllerLifecycle } from "./controller-lifecycle.js";
import { normalizeParticipantSessionId } from "./delivery-input.js";
import {
  buildParticipantRuntimeBooklets,
  getParticipantCodeBookletAssignments
} from "./participant-booklets.js";
import type { ParticipantLogBuilder } from "./participant-log-builder.js";
import { findParticipantRosterEntryByLoginKey } from "./participant-lookup.js";
import { normalizeOptionalRuntimeBookletKey } from "./progress-input.js";
import { requireParticipantTestRunUnlocked } from "./run-access.js";
import {
  activateCurrentTestletTimer,
  buildTestletTimeLeftTestStateEntry
} from "./testlet-timer.js";
import { resolveVisibleBookletUnits } from "../runtime-booklet-path.js";
import type { WorkspaceActivity } from "../workspace-activity.js";

type ParticipantLaunchDependencies = {
  repository: Pick<FirstSliceRepository,
    | "activateParticipantController"
    | "getOrCreateTestRunForAssignment"
    | "listParticipantRosterEntriesByWorkspace"
    | "listTestRunsByParticipantSessionId"
    | "mutateParticipantRun"
  >;
  now: () => string;
  idGenerator: () => string;
  requireAccessibleParticipantSession: ParticipantSessions["requireAccessibleParticipantSession"];
  requireParticipantContentRelease: ParticipantSessions["requireParticipantContentRelease"];
  buildWorkspaceActivity: WorkspaceActivity["buildWorkspaceActivity"];
  buildParticipantTestLogs: ParticipantLogBuilder["buildParticipantTestLogs"];
};

export function createParticipantLaunch(dependencies: ParticipantLaunchDependencies) {
  const {
    repository,
    now,
    idGenerator,
    requireAccessibleParticipantSession,
    requireParticipantContentRelease,
    buildWorkspaceActivity,
    buildParticipantTestLogs
  } = dependencies;

  const launchParticipantRun = async (
    input: Parameters<FirstSliceServices["participantRuntime"]["launch"]>[0],
    deferExistingActivation = false
  ): Promise<TestRun> => {
    const browserControllerLifecycle = usesBrowserControllerLifecycle(input.controllerLifecycle);
    const participantSessionId = normalizeParticipantSessionId(
      input.participantSessionId
    );
    const participantSession = await requireAccessibleParticipantSession(
      participantSessionId
    );
    const activateSession = async (testRun: TestRun): Promise<TestRun> => {
      try {
        const result = await repository.activateParticipantController({ testRunId: testRun.testRunId,
          participantSessionId, tenantId: testRun.tenantId, workspaceId: testRun.workspaceId,
          contentReleaseId: testRun.contentReleaseId, activatedAt: now() });
        if (!result) throw new FirstSliceError(409, "participant_controller_scope_changed", "The controller's parent scope changed during entry.");
        return result.testRun;
      } catch (error) {
        if (error instanceof ParticipantControllerActivationError) throw new FirstSliceError(error.statusCode, error.errorCode, error.message);
        throw error;
      }
    };
    const contentRelease = await requireParticipantContentRelease(participantSession);

    const requestedBookletKey = normalizeOptionalRuntimeBookletKey(
      input.bookletKey
    );
    const rosterEntry = await findParticipantRosterEntryByLoginKey(
      repository,
      participantSession.tenantId,
      participantSession.workspaceId,
      participantSession.loginKey
    );
    const assignedBookletKeys = [
      ...new Set(
        getParticipantCodeBookletAssignments(
          rosterEntry,
          participantSession.participantCode
        ).map(assignment => assignment.bookletKey)
      )
    ];
    const testRuns = (
      await repository.listTestRunsByParticipantSessionId(
        participantSession.participantSessionId
      )
    ).map(normalizeTestRun);
    testRuns.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
    const runtimeBooklets = buildParticipantRuntimeBooklets({
      contentRelease,
      participantRosterEntry: rosterEntry,
      participantCode: participantSession.participantCode,
      testRuns
    });
    const selectedRuntimeBooklet = requestedBookletKey
      ? runtimeBooklets.find(booklet => booklet.bookletKey === requestedBookletKey) ??
        runtimeBooklets.find(
          booklet => booklet.sourceBookletKey === requestedBookletKey &&
            (booklet.status === "in_progress" || booklet.status === "locked")
        ) ??
        runtimeBooklets.find(
          booklet =>
            booklet.sourceBookletKey === requestedBookletKey &&
            booklet.status === "available"
        ) ?? runtimeBooklets.find(booklet => booklet.sourceBookletKey === requestedBookletKey)
      : runtimeBooklets.find(booklet => booklet.bookletKey ===
          testRuns.find(run => run.status !== "completed")?.bookletAssignmentKey) ??
        runtimeBooklets.find(booklet => booklet.status === "available");
    // Source can reopen an already owned Test after its code bucket changes.
    // This does not grant a new Test or repopulate the current assignment list.
    const retainedNativeRun = participantSession.originalLoginKey !== undefined && requestedBookletKey && !selectedRuntimeBooklet
      ? testRuns.find(run => (run.bookletAssignmentKey ?? run.bookletKey) === requestedBookletKey &&
        run.tenantId === participantSession.tenantId && run.workspaceId === participantSession.workspaceId &&
        run.contentReleaseId === contentRelease.contentReleaseId) : undefined;
    if (requestedBookletKey && (assignedBookletKeys.length > 0 || rosterEntry?.originalLoginIdentity) && !selectedRuntimeBooklet && !retainedNativeRun) {
      throw new FirstSliceError(
        403,
        "booklet_not_assigned",
        `Booklet assignment '${requestedBookletKey}' is not assigned to participant '${participantSession.loginKey}'.`
      );
    }
    const effectiveBookletKey =
      selectedRuntimeBooklet?.sourceBookletKey || retainedNativeRun?.bookletKey || requestedBookletKey || "";
    const bookletSource = requestedBookletKey
      ? "request"
      : assignedBookletKeys.length > 0
        ? "participant_roster"
        : "active_release_default";
    const selectedBooklet = contentRelease.runtimeSnapshot.bookletEntries.find(
      booklet => booklet.bookletKey === effectiveBookletKey
    );

    if (effectiveBookletKey && !selectedBooklet) {
      throw new FirstSliceError(
        404,
        "booklet_not_found",
        `Booklet '${effectiveBookletKey}' was not found in active content release '${contentRelease.contentReleaseId}'.`
      );
    }
    if (selectedRuntimeBooklet?.status === "completed") {
      throw new FirstSliceError(
        409,
        "booklet_already_completed",
        `Booklet '${effectiveBookletKey}' is already completed in participant session '${participantSessionId}'.`
      );
    }
    if (!selectedBooklet) {
      throw new FirstSliceError(
        409,
        participantSession.status === "closed"
          ? "participant_session_closed"
          : "participant_session_has_no_available_booklet",
        participantSession.status === "closed"
          ? `Participant session '${participantSessionId}' is already closed.`
          : `Participant session '${participantSessionId}' has no available booklet.`
      );
    }

    const existingRun = retainedNativeRun ?? testRuns.find(run =>
      (participantSession.originalLoginKey !== undefined
        ? sameOriginalTestName(run.originalResultState?.bookletName ?? run.bookletAssignmentKey ?? run.bookletKey, selectedRuntimeBooklet?.bookletKey ?? selectedBooklet.bookletKey)
        : (run.bookletAssignmentKey ?? run.bookletKey) === (selectedRuntimeBooklet?.bookletKey ?? selectedBooklet.bookletKey)));
    if (existingRun && !(participantSession.originalLoginKey !== undefined && existingRun.status === "created")) {
      requireParticipantTestRunUnlocked(existingRun);
      if (existingRun.status === "completed") {
        throw new FirstSliceError(409, "booklet_already_completed",
          `Booklet '${effectiveBookletKey}' is already completed in participant session '${participantSessionId}'.`);
      }
      return deferExistingActivation ? existingRun : activateSession(existingRun);
    }

    const timestamp = now();
    const executionMode = resolveParticipantExecutionMode(
      participantSession.executionMode ?? rosterEntry?.executionMode
    );
    const initialTestRun = withEvaluatedBookletStates(selectedBooklet, {
      testRunId: idGenerator(),
      participantSessionId: participantSession.participantSessionId,
      tenantId: participantSession.tenantId,
      workspaceId: participantSession.workspaceId,
      contentReleaseId: contentRelease.contentReleaseId,
      bookletKey: selectedBooklet.bookletKey,
      executionMode: executionMode.mode,
      bookletAssignmentKey:
        selectedRuntimeBooklet?.bookletKey ?? selectedBooklet.bookletKey,
      presetBookletStates: selectedRuntimeBooklet?.statePreset ?? {},
      status: "running",
      locked: false,
      currentUnitKey: null,
      unitResponses: {},
      originalResultState: {lastOpenedAt: null, lastTestStateAt: null, hasTestState: false,
        ...(participantSession.originalLoginKey === undefined ? {} : {
          bookletName: selectedRuntimeBooklet?.bookletKey ?? selectedBooklet.bookletKey,
          bookletLabel: selectedBooklet.originalBookletLabel ?? selectedBooklet.displayLabel
        })},
      unlockedTestletKeys: [],
      monitorNavigationUnlocked: false,
      testletTimers: {},
      lockedTestletKeys: [],
      lockedUnitKeys: [],
      createdAt: timestamp,
      updatedAt: timestamp,
      completedAt: null
    });
    const firstUnit = resolveVisibleBookletUnits(
      selectedBooklet,
      initialTestRun
    )[0];
    const firstUnitRequiresCode = (firstUnit?.testletPath ?? []).some(
      testletKey =>
        Boolean(
          selectedBooklet.testletEntries?.find(
            testlet => testlet.testletKey === testletKey
          )?.restrictions?.codeToEnter?.code
        )
    );
    const testRun: TestRun = {
      ...initialTestRun,
      currentUnitKey: firstUnitRequiresCode
        ? null
        : firstUnit?.unitKey ?? null
    };
    const initializeEntry = (context: ParticipantRunMutationContext) => {
        const currentParent = context.participantSession;
        if (currentParent.participantCode !== participantSession.participantCode ||
          resolveParticipantExecutionMode(currentParent.executionMode ?? rosterEntry?.executionMode).mode !== executionMode.mode) {
          throw new FirstSliceError(409, "participant_entry_changed",
            "Participant code or execution mode changed before the new Run could start.");
        }
        // Read eligibility and start the timer only after acquiring the parent's
        // reservation lock. A losing candidate never initializes any artifacts.
        const activatedAt = now();
        requireParticipantTestRunUnlocked(context.testRun);
        const enteringRun = context.testRun.status === "created" ? withEvaluatedBookletStates(selectedBooklet,
          {...context.testRun, status: "running", currentUnitKey: context.testRun.currentUnitKey ?? testRun.currentUnitKey}) : context.testRun;
        const activation = prepareParticipantControllerActivation({ ...enteringRun, activatedAt }, currentParent, enteringRun);
        if (!activation) throw new FirstSliceError(409, "participant_controller_scope_changed",
          "The controller's parent scope changed during entry.");
        const activated = activateCurrentTestletTimer(contentRelease, normalizeTestRun(enteringRun), activatedAt);
        const freshRun = { ...activated.testRun, updatedAt: activatedAt };
        const entries: ParticipantTestLogEntryInput[] = [];
        const activityEvents: WorkspaceActivityEvent[] = [];
        if (activated.startedTestletKey) {
          if (executionMode.saveResponses) entries.push(buildTestletTimeLeftTestStateEntry(freshRun, activatedAt));
          const testletKey = activated.startedTestletKey;
          const timer = freshRun.testletTimers?.[testletKey];
          activityEvents.push(buildWorkspaceActivity({ tenantId: freshRun.tenantId, workspaceId: freshRun.workspaceId,
            eventType: "testlet_timer_started", subjectType: "test_run", subjectId: freshRun.testRunId,
            summary: `Timed block '${testletKey}' started for run '${freshRun.testRunId}'.`,
            details: { testletKey, durationSeconds: timer?.durationSeconds ?? null,
              expiresAt: timer?.expiresAt ?? null, currentUnitKey: freshRun.currentUnitKey } }));
        }
        if (executionMode.saveResponses) {
          if (!browserControllerLifecycle) entries.push({ key: "CONTROLLER", timeStamp: Date.parse(activatedAt), content: "RUNNING" });
          if (freshRun.currentUnitKey) entries.push({ key: "CURRENT_UNIT_ID", timeStamp: Date.parse(activatedAt), content: freshRun.currentUnitKey });
          if (Object.keys(freshRun.bookletStates ?? {}).length) entries.push(buildBookletStatesTestStateEntry(freshRun, activatedAt));
        }
        activityEvents.push(buildWorkspaceActivity({ tenantId: freshRun.tenantId, workspaceId: freshRun.workspaceId,
          eventType: "participant_session_resumed", subjectType: "test_run", subjectId: freshRun.testRunId,
          summary: `Participant session '${currentParent.participantSessionId}' started a run.`,
          details: { participantSessionId: currentParent.participantSessionId, bookletKey: freshRun.bookletKey,
            bookletAssignmentKey: freshRun.bookletAssignmentKey, currentUnitKey: freshRun.currentUnitKey, bookletSource } }));
        return { testRun: freshRun,
          testLogs: executionMode.saveResponses ? buildParticipantTestLogs({ testRun: freshRun, batches: [{ entries }] }) : [],
          activityEvents, controllerEntryActive: true, originalResultOpenedAt: activatedAt,
          ...(entries.length ? {originalResultTestStateAt: activatedAt} : {}),
          ...(activation.activated ? { participantSession: activation.participantSession } : {}) };
    };
    let reservation: Awaited<ReturnType<FirstSliceRepository["getOrCreateTestRunForAssignment"]>>;
    let enteredNativeCreated = false;
    try {
      reservation = await repository.getOrCreateTestRunForAssignment(testRun, initializeEntry);
      if (!reservation.created && reservation.testRun.status === "created" && participantSession.originalLoginKey !== undefined) {
        const entry = await repository.mutateParticipantRun(reservation.testRun, context =>
          context.testRun.status === "created" ? initializeEntry(context) : null);
        if (!entry) throw new FirstSliceError(409, "participant_controller_scope_changed", "The controller's parent scope changed during entry.");
        reservation = {...reservation, testRun: entry.testRun}; enteredNativeCreated = entry.applied;
      }
    } catch (error) {
      if (error instanceof ParticipantControllerActivationError) throw new FirstSliceError(error.statusCode, error.errorCode, error.message);
      throw error;
    }
    const effectiveTestRun = normalizeTestRun(reservation.testRun);
    requireParticipantTestRunUnlocked(effectiveTestRun);
    if (effectiveTestRun.status === "completed") {
      throw new FirstSliceError(409, "booklet_already_completed",
        `Booklet '${effectiveBookletKey}' is already completed in participant session '${participantSessionId}'.`);
    }
    return !reservation.created && !enteredNativeCreated && !deferExistingActivation ? activateSession(effectiveTestRun) : effectiveTestRun;
  };

  return { launchParticipantRun };
}

export type ParticipantLaunch = ReturnType<typeof createParticipantLaunch>;
