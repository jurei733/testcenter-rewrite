import {
  compileBookletRuntimePolicy,
  isBookletPlayerEndAllowed,
  parseVeronaUnitResponse
} from "@testcenter-rewrite-app/contracts";
import { bookletNavigationDeniedReasons } from "@testcenter-rewrite-app/contracts/booklet-completeness";
import type {
  ContentRelease,
  ParticipantCurrentRunState,
  SourcePackageUnitEntry,
  TestRun
} from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "../first-slice-error.js";
import { isUnitLeaveLocked, resolveCurrentLeaveLock } from "./leave-lock.js";
import { resolveParticipantExecutionMode } from "../participant-run-projection.js";
import { resolveVisibleBookletUnits } from "../runtime-booklet-path.js";
import { findTestletCodeGate, participantCurrentTestletCodeGate } from "./testlet-access.js";
import { resolveTestletCompletenessPolicy } from "./testlet-completeness.js";
import {
  findClosedTimedTestlet,
  isLeavingForbiddenTimedTestlet,
  resolveLeavingTimedTestlet
} from "./timed-leave.js";

export const resolveBookletNavigationState = (
  contentRelease: ContentRelease,
  testRun: TestRun
): ParticipantCurrentRunState["navigation"] => {
  const booklet = contentRelease.runtimeSnapshot.bookletEntries.find(
    candidate => candidate.bookletKey === testRun.bookletKey
  );
  const policy = booklet?.policy ?? compileBookletRuntimePolicy({});
  const executionMode = resolveParticipantExecutionMode(testRun.executionMode);
  const completenessPolicy = resolveTestletCompletenessPolicy(
    booklet,
    testRun.currentUnitKey,
    policy
  );
  const units = resolveVisibleBookletUnits(booklet, testRun);
  const currentIndex = units.findIndex(
    unit => unit.unitKey === testRun.currentUnitKey
  );
  const currentResponse = testRun.currentUnitKey
    ? testRun.unitResponses[testRun.currentUnitKey] ?? ""
    : "";
  const veronaResponse = parseVeronaUnitResponse(currentResponse);
  const presentationProgress =
    currentIndex < 0
      ? "complete"
      : veronaResponse
        ? veronaResponse.unitState.presentationProgress
        : "complete";
  const responseProgress =
    currentIndex < 0
      ? "complete"
      : veronaResponse
        ? veronaResponse.unitState.responseProgress
        : currentResponse.trim()
          ? "complete"
          : "none";
  const navigationRestrictionsBypassed =
    testRun.monitorNavigationUnlocked || !executionMode.forceNaviRestrictions;
  const backwardCompletenessReasons = bookletNavigationDeniedReasons({
    policy: completenessPolicy,
    direction: "backward",
    presentationProgress,
    responseProgress
  });
  const forwardCompletenessReasons = bookletNavigationDeniedReasons({
    policy: completenessPolicy,
    direction: "forward",
    presentationProgress,
    responseProgress
  });
  const backwardDeniedReasons = navigationRestrictionsBypassed
    ? []
    : [...backwardCompletenessReasons];
  const forwardDeniedReasons = navigationRestrictionsBypassed
    ? []
    : [...forwardCompletenessReasons];
  const backwardAdvisoryReasons = executionMode.forceNaviRestrictions
    ? []
    : backwardCompletenessReasons;
  const forwardAdvisoryReasons = executionMode.forceNaviRestrictions
    ? []
    : forwardCompletenessReasons;
  const addTimerAdvisory = (
    reasons: string[],
    targetUnitKey: string | null
  ): void => {
    if (executionMode.forceTimeRestrictions) {
      return;
    }
    const leave = resolveLeavingTimedTestlet(booklet, testRun, targetUnitKey)
      ?.restrictions?.timeMax?.leave;
    const reason =
      leave === "forbidden"
        ? "testlet_time_leave_forbidden"
        : leave === "confirm"
          ? "testlet_time_leave_confirmation_required"
          : null;
    if (reason && !reasons.includes(reason)) {
      reasons.push(reason);
    }
  };
  const isUnitInaccessible = (unit: SourcePackageUnitEntry): boolean =>
    executionMode.forceNaviRestrictions &&
    (isUnitLeaveLocked(booklet, testRun, unit.unitKey) ||
      Boolean(findClosedTimedTestlet(booklet, testRun, unit)));
  let previousUnitIndex = -1;
  for (let index = currentIndex - 1; index >= 0; index -= 1) {
    if (!isUnitInaccessible(units[index])) {
      previousUnitIndex = index;
      break;
    }
  }
  let nextUnitIndex = -1;
  for (
    let index = Math.max(currentIndex + 1, 0);
    index < units.length;
    index += 1
  ) {
    if (!isUnitInaccessible(units[index])) {
      nextUnitIndex = index;
      break;
    }
  }
  const previousUnitKey =
    previousUnitIndex >= 0 ? units[previousUnitIndex]?.unitKey ?? null : null;
  const nextUnitKey =
    nextUnitIndex >= 0 ? units[nextUnitIndex]?.unitKey ?? null : null;
  addTimerAdvisory(backwardAdvisoryReasons, previousUnitKey);
  addTimerAdvisory(forwardAdvisoryReasons, nextUnitKey);
  const nextTestletGate = testRun.monitorNavigationUnlocked
    ? null
    : participantCurrentTestletCodeGate(booklet, testRun) ?? findTestletCodeGate({
        booklet,
        testRun,
        firstUnitIndex:
          (booklet?.unitEntries.findIndex(
            unit => unit.unitKey === testRun.currentUnitKey
          ) ?? -1) + 1,
        lastUnitIndex:
          booklet?.unitEntries.findIndex(
            unit => unit.unitKey === nextUnitKey
          ) ?? -1
      });
  if (nextTestletGate) {
    forwardDeniedReasons.push("testlet_code_required");
  }
  if (
    executionMode.forceTimeRestrictions &&
    isLeavingForbiddenTimedTestlet(booklet, testRun, nextUnitKey) &&
    !forwardDeniedReasons.includes("testlet_time_leave_forbidden")
  ) {
    forwardDeniedReasons.push("testlet_time_leave_forbidden");
  }
  if (
    executionMode.forceTimeRestrictions &&
    isLeavingForbiddenTimedTestlet(booklet, testRun, previousUnitKey) &&
    !backwardDeniedReasons.includes("testlet_time_leave_forbidden")
  ) {
    backwardDeniedReasons.push("testlet_time_leave_forbidden");
  }
  const remainingTestletGate = testRun.monitorNavigationUnlocked
    ? null
    : findTestletCodeGate({
        booklet,
        testRun,
        firstUnitIndex:
          (booklet?.unitEntries.findIndex(
            unit => unit.unitKey === testRun.currentUnitKey
          ) ?? -1) + 1,
        lastUnitIndex: (booklet?.unitEntries.length ?? 0) - 1
      });
  const isLastUnit = currentIndex >= 0 && currentIndex === units.length - 1;
  const canComplete =
    currentIndex >= 0 &&
    testRun.status !== "completed" &&
    forwardDeniedReasons.length === 0 &&
    remainingTestletGate == null &&
    (!executionMode.forceTimeRestrictions ||
      !isLeavingForbiddenTimedTestlet(booklet, testRun, null));
  if (canComplete) {
    addTimerAdvisory(forwardAdvisoryReasons, null);
  }
  const canPlayerEnd =
    canComplete &&
    isBookletPlayerEndAllowed(policy.navigation.playerEnd, isLastUnit);

  return {
    previousUnitKey,
    nextUnitKey,
    canGoPrevious:
      testRun.status === "running" &&
      previousUnitKey != null &&
      backwardDeniedReasons.length === 0,
    canGoNext:
      testRun.status === "running" &&
      nextUnitKey != null &&
      forwardDeniedReasons.length === 0,
    canComplete,
    canPlayerEnd,
    backwardDeniedReasons,
    forwardDeniedReasons,
    backwardAdvisoryReasons,
    forwardAdvisoryReasons,
    nextTestletGate
  };
};

export const requireBookletNavigationAllowed = (input: {
  contentRelease: ContentRelease;
  testRun: TestRun;
  targetUnitKey: string | null;
  confirmTestletTimeLeave?: boolean;
  confirmTestletLeaveLock?: boolean;
}): void => {
  const currentUnitKey = input.testRun.currentUnitKey;
  if (!input.targetUnitKey || currentUnitKey === input.targetUnitKey) {
    return;
  }
  const booklet = input.contentRelease.runtimeSnapshot.bookletEntries.find(
    candidate => candidate.bookletKey === input.testRun.bookletKey
  );
  const executionMode = resolveParticipantExecutionMode(
    input.testRun.executionMode
  );
  const units = booklet?.unitEntries ?? [];
  const currentIndex = currentUnitKey
    ? units.findIndex(unit => unit.unitKey === currentUnitKey)
    : -1;
  const targetIndex = units.findIndex(unit => unit.unitKey === input.targetUnitKey);
  if ((currentUnitKey && currentIndex < 0) || targetIndex < 0) {
    return;
  }
  const navigation = resolveBookletNavigationState(
    input.contentRelease,
    input.testRun
  );
  const direction = targetIndex > currentIndex ? "forward" : "backward";
  const deniedReasons =
    direction === "forward"
      ? navigation.forwardDeniedReasons
      : navigation.backwardDeniedReasons;
  const targetIsVisible = resolveVisibleBookletUnits(
    booklet,
    input.testRun
  ).some(unit => unit.unitKey === input.targetUnitKey);
  if (!targetIsVisible) {
    deniedReasons.push("adaptive_unit_hidden");
  }
  const directTestletGate =
    direction === "forward"
      ? findTestletCodeGate({
          booklet,
          testRun: input.testRun,
          firstUnitIndex: currentIndex + 1,
          lastUnitIndex: targetIndex
        })
      : null;
  if (
    directTestletGate &&
    !deniedReasons.includes("testlet_code_required")
  ) {
    deniedReasons.push("testlet_code_required");
  }
  if (!executionMode.forceNaviRestrictions) {
    if (deniedReasons.length > 0) {
      throw new FirstSliceError(
        409,
        "booklet_navigation_denied",
        `Unit '${input.targetUnitKey}' is not part of the active booklet route.`,
        {
          currentUnitKey,
          targetUnitKey: input.targetUnitKey,
          direction,
          deniedReasons,
          ...(directTestletGate ? { testletGate: directTestletGate } : {})
        }
      );
    }
    return;
  }
  const closedTimedTestlet = findClosedTimedTestlet(
    booklet,
    input.testRun,
    units[targetIndex]
  );
  if (
    closedTimedTestlet &&
    !deniedReasons.includes("testlet_time_closed")
  ) {
    deniedReasons.push("testlet_time_closed");
  }
  if (
    isUnitLeaveLocked(booklet, input.testRun, input.targetUnitKey) &&
    !deniedReasons.includes("testlet_leave_locked")
  ) {
    deniedReasons.push("testlet_leave_locked");
  }
  if (
    isLeavingForbiddenTimedTestlet(
      booklet,
      input.testRun,
      input.targetUnitKey
    ) &&
    !deniedReasons.includes("testlet_time_leave_forbidden")
  ) {
    deniedReasons.push("testlet_time_leave_forbidden");
  }
  const leavingTimedTestlet = resolveLeavingTimedTestlet(
    booklet,
    input.testRun,
    input.targetUnitKey
  );
  if (
    leavingTimedTestlet?.restrictions?.timeMax?.leave === "confirm" &&
    !input.confirmTestletTimeLeave &&
    !deniedReasons.includes("testlet_time_leave_confirmation_required")
  ) {
    deniedReasons.push("testlet_time_leave_confirmation_required");
  }
  const leavingLock = resolveCurrentLeaveLock(
    booklet,
    input.testRun,
    input.targetUnitKey
  );
  if (
    leavingLock?.confirm &&
    !input.confirmTestletLeaveLock &&
    deniedReasons.length === 0 &&
    !deniedReasons.includes("testlet_leave_confirmation_required")
  ) {
    deniedReasons.push("testlet_leave_confirmation_required");
  }
  if (deniedReasons.length > 0) {
    throw new FirstSliceError(
      409,
      "booklet_navigation_denied",
      `Unit '${currentUnitKey}' cannot be left ${direction} because the booklet completion policy is not satisfied.`,
      {
        currentUnitKey,
        targetUnitKey: input.targetUnitKey,
        direction,
        deniedReasons,
        ...(directTestletGate ? { testletGate: directTestletGate } : {})
      }
    );
  }
};
