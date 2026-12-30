import {
  evaluateParticipantDebugConditions,
  parseParticipantDebugConditionElement
} from "@testcenter-rewrite-app/contracts/participant-debug-condition";
import {
  buildParticipantDebugSnapshot
} from "@testcenter-rewrite-app/contracts/participant-debug-runtime";
import type { ParticipantCurrentRunState } from "@testcenter-rewrite-app/domain";
import { DOMParser } from "@xmldom/xmldom";
import { FirstSliceError } from "../first-slice-error.js";
import type { FirstSliceRepository } from "../ports/repository-contracts.js";
import type { ParticipantRuntimePort } from "../ports/participant-contracts.js";
import { normalizeTestRun, resolveParticipantExecutionMode } from "../participant-run-projection.js";
import { resolveBookletNavigationState } from "./booklet-navigation.js";
import { resolveRuntimeBooklet } from "./booklet-projection.js";
import { normalizeParticipantSessionId, normalizeTestRunId } from "./delivery-input.js";
import { applyParticipantExecutionModeToBookletPolicy } from "./execution-policy.js";
import { isUnitLeaveLocked, resolveActiveLeaveLock } from "./leave-lock.js";
import {
  buildParticipantRuntimeBooklets,
  sanitizeParticipantRosterEntryForSession
} from "./participant-booklets.js";
import { findParticipantRosterEntryByLoginKey } from "./participant-lookup.js";
import {
  getSelectedParticipantSessionRun,
  resolveParticipantSessionScope
} from "./participant-session-scope.js";
import type { ParticipantSessions } from "./participant-sessions.js";
import type { RunMutations } from "./run-mutations.js";
import type { RuntimeReleases } from "./runtime-releases.js";
import {
  resolveRuntimeBookletAssets,
  resolveRuntimeBookletUnits,
  resolveRuntimeUnit
} from "./runtime-units.js";
import { participantCurrentUnitParentLocked } from "./testlet-access.js";
import { resolveTestletCompletenessPolicy } from "./testlet-completeness.js";
import { resolveActiveTestletTimer } from "./testlet-timer.js";
import { resolveAdaptiveStates } from "../runtime-booklet-path.js";

export type CurrentRunDependencies = {
  repository: Pick<FirstSliceRepository,
    | "getContentReleaseById"
    | "getTestRunById"
    | "listParticipantRosterEntriesByWorkspace"
    | "listTenants"
    | "listTestRunsByParticipantSessionId"
    | "listWorkspacesByTenantId"
  >;
  now: () => string;
  requireRuntimeContentRelease: RuntimeReleases["requireRuntimeContentRelease"];
  requireAccessibleParticipantSession: ParticipantSessions["requireAccessibleParticipantSession"];
  persistEffectiveTestletTimerState: RunMutations["persistEffectiveTestletTimerState"];
};

type CurrentRun = Pick<ParticipantRuntimePort,
  | "getCurrentRunState"
  | "getControllerContext"
  | "getDebugState"
>;

export function createCurrentRun(dependencies: CurrentRunDependencies): CurrentRun {
  const {
    repository,
    now,
    requireRuntimeContentRelease,
    requireAccessibleParticipantSession,
    persistEffectiveTestletTimerState
  } = dependencies;

  return {
    async getCurrentRunState(input) {
      const participantSessionId = normalizeParticipantSessionId(
        input.participantSessionId
      );
      const participantSession = await requireAccessibleParticipantSession(
        participantSessionId
      );
      const scope = await resolveParticipantSessionScope(
        repository,
        participantSession
      );
      const latestTestRun = await getSelectedParticipantSessionRun(
        repository,
        participantSession,
        input.testRunId
      );

      if (!latestTestRun) {
        throw new FirstSliceError(
          409,
          "participant_session_has_no_current_run",
          `Participant session '${participantSessionId}' has no current test run yet.`
        );
      }

      const storedCurrentTestRun = normalizeTestRun(latestTestRun);
      const contentRelease = await requireRuntimeContentRelease(
        repository,
        storedCurrentTestRun.contentReleaseId
      );
      const currentTimestamp = now();
      const currentTestRun = await persistEffectiveTestletTimerState({
        contentRelease,
        testRun: storedCurrentTestRun,
        timestamp: currentTimestamp,
        ensureBookletStates: true
      });
      const currentBooklet = contentRelease.runtimeSnapshot.bookletEntries.find(
        booklet => booklet.bookletKey === currentTestRun.bookletKey
      );
      const participantRosterEntry = await findParticipantRosterEntryByLoginKey(
        repository,
        participantSession.tenantId,
        participantSession.workspaceId,
        participantSession.loginKey
      );
      const testRuns = (
        await repository.listTestRunsByParticipantSessionId(
          participantSession.participantSessionId
        )
      ).map(normalizeTestRun);
      const resolvedNavigation = resolveBookletNavigationState(
        contentRelease,
        currentTestRun
      );
      const navigation = currentTestRun.locked
        ? {
            ...resolvedNavigation,
            canGoPrevious: false,
            canGoNext: false,
            canComplete: false,
            canPlayerEnd: false,
            nextTestletGate: null
          }
        : resolvedNavigation;
      const availableActions: ParticipantCurrentRunState["availableActions"] = [];
      const executionMode = resolveParticipantExecutionMode(
        currentTestRun.executionMode ?? participantSession.executionMode
      );
      if (currentTestRun.locked) {
        // A whole-test monitor lock is independent of the paused/running state.
      } else if (
        currentTestRun.status === "paused" &&
        currentTestRun.pauseSource !== "monitor"
      ) {
        availableActions.push("resume");
      } else if (currentTestRun.status === "running") {
        availableActions.push("save_progress");
      }
      if (
        !currentTestRun.locked &&
        currentTestRun.status === "running" &&
        navigation.canComplete
      ) {
        availableActions.push("complete");
      }
      if (
        !currentTestRun.locked &&
        currentTestRun.status === "running" &&
        executionMode.canReview
      ) {
        availableActions.push("review");
      }
      if (
        executionMode.canChangeStateOptions &&
        currentTestRun.status === "running" &&
        !currentTestRun.locked &&
        (currentBooklet?.stateEntries?.length ?? 0) > 0
      ) {
        availableActions.push("change_state_options");
      }

      const runtimeBooklet = resolveRuntimeBooklet(
        contentRelease,
        currentTestRun.bookletKey
      );
      const participantBooklet = {
        ...runtimeBooklet,
        policy: applyParticipantExecutionModeToBookletPolicy(
          runtimeBooklet.policy,
          executionMode
        )
      };

      return {
        participantSession,
        participantRosterEntry: sanitizeParticipantRosterEntryForSession(
          participantRosterEntry,
          participantSession.participantCode
        ),
        scope,
        executionMode,
        testRun: currentTestRun,
        booklet: participantBooklet,
        currentUnit: {
          ...resolveRuntimeUnit(contentRelease, currentTestRun.bookletKey, currentTestRun.currentUnitKey),
          parentLocked: participantCurrentUnitParentLocked(currentBooklet, currentTestRun, currentTimestamp),
          completenessPolicy: isUnitLeaveLocked(currentBooklet, currentTestRun, currentTestRun.currentUnitKey)
            ? { requirePresentationComplete: "off", requireResponseComplete: "off" }
            : (() => {
                const policy = resolveTestletCompletenessPolicy(currentBooklet, currentTestRun.currentUnitKey, runtimeBooklet.policy);
                return { requirePresentationComplete: policy.navigation.requirePresentationComplete,
                  requireResponseComplete: policy.navigation.requireResponseComplete };
              })()
        },
        ...(input.includeBookletAssets
          ? {
              bookletAssets: resolveRuntimeBookletAssets(
                contentRelease,
                currentTestRun.bookletKey
              )
            }
          : {}),
        ...((contentRelease.runtimeSnapshot.resourceEntries?.length || contentRelease.runtimeSnapshot.workspaceFilePublication)
          ? {
              resourceBasePath: `/api/v1/participant/sessions/${encodeURIComponent(participantSessionId)}/resources`
            }
          : {}),
        bookletUnits: resolveRuntimeBookletUnits(
          contentRelease,
          currentTestRun.bookletKey,
          currentTestRun
        ),
        adaptiveStates: resolveAdaptiveStates(
          currentBooklet,
          currentTestRun
        ),
        activeTestletTimer: resolveActiveTestletTimer(
          contentRelease,
          currentTestRun,
          currentTimestamp
        ),
        activeLeaveLock: resolveActiveLeaveLock(
          contentRelease,
          currentTestRun
        ),
        booklets: buildParticipantRuntimeBooklets({
          contentRelease,
          participantRosterEntry,
          participantCode: participantSession.participantCode,
          testRuns
        }),
        navigation,
        availableActions
      };
    },
    async getControllerContext(input) {
      const participantSession = await requireAccessibleParticipantSession(normalizeParticipantSessionId(input.participantSessionId));
      const testRun = await getSelectedParticipantSessionRun(repository, participantSession, input.testRunId);
      if (!testRun) throw new FirstSliceError(409, "participant_session_has_no_current_run", "The participant session has no selected Run.");
      if (testRun.tenantId !== participantSession.tenantId || testRun.workspaceId !== participantSession.workspaceId) {
        throw new FirstSliceError(404, "test_run_not_found", "The selected Run was not found.");
      }
      return { participantSession, testRun: normalizeTestRun(testRun) };
    },
    async getDebugState(input) {
      const session = await requireAccessibleParticipantSession(normalizeParticipantSessionId(input.participantSessionId));
      const selected = await getSelectedParticipantSessionRun(repository, session, normalizeTestRunId(input.testRunId));
      if (!selected) throw new FirstSliceError(404, "test_run_not_found", "The selected Run was not found.");
      const release = await requireRuntimeContentRelease(repository, selected.contentReleaseId);
      if (release.tenantId !== selected.tenantId || release.workspaceId !== selected.workspaceId) {
        throw new FirstSliceError(404, "test_run_not_found", "The selected Run's content was not found.");
      }
      const booklet = release.runtimeSnapshot.bookletEntries.find(entry => entry.bookletKey === selected.bookletKey);
      if (!booklet) throw new FirstSliceError(404, "booklet_not_found", "The selected Run's booklet was not found.");
      const overrides = input.unitResponses;
      const units = new Set(booklet.unitEntries.map(unit => unit.unitKey));
      if (overrides !== undefined && (!overrides || typeof overrides !== "object" || Array.isArray(overrides) ||
        Object.entries(overrides).some(([key, value]) => !units.has(key) || typeof value !== "string"))) {
        throw new FirstSliceError(400, "participant_debug_responses_invalid", "Debug responses must contain strings for Units in the selected booklet.");
      }
      const snapshot = buildParticipantDebugSnapshot(booklet, { ...selected, unitResponses: { ...selected.unitResponses, ...overrides } });
      // Diagnostics retain the same access-code visibility as participant navigation.
      if (!resolveParticipantExecutionMode(selected.executionMode).showCode) {
        for (const testlet of snapshot.booklet.testletEntries ?? []) {
          if (testlet.restrictions?.codeToEnter) testlet.restrictions.codeToEnter.code = "";
        }
      }
      if (input.conditionXml !== undefined) {
        const xml = input.conditionXml;
        if (typeof xml !== "string" || xml.length > 32_768 || /<!DOCTYPE|<!ENTITY/i.test(xml)) {
          throw new FirstSliceError(400, "participant_debug_condition_invalid", "A condition must be XML without a document type and at most 32768 characters.");
        }
        try {
          const document = new DOMParser({ onError(level, message) { throw new Error(`${level}: ${message}`); } })
            .parseFromString(xml.replace(/^\uFEFF/gm, ""), "application/xml");
          if (!document.documentElement) throw new Error("The XML condition has no root element.");
          snapshot.conditionResults = evaluateParticipantDebugConditions(snapshot, parseParticipantDebugConditionElement(document.documentElement));
        } catch (error) {
          throw new FirstSliceError(400, "participant_debug_condition_invalid", error instanceof Error ? error.message : String(error));
        }
      }
      return snapshot;
    }
  };
}
