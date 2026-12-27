import type { TestRun } from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "../first-slice-error.js";

export function requireStoredTestRun(
  run: TestRun | null,
  testRunId: string
): asserts run is TestRun {
  if (!run) {
    throw new FirstSliceError(
      404,
      "test_run_not_found",
      `Test run '${testRunId}' was not found.`
    );
  }
}

export const requireParticipantTestRunUnlocked = (testRun: TestRun): void => {
  if (testRun.locked === true) {
    throw new FirstSliceError(
      423,
      "test_run_locked",
      `Test run '${testRun.testRunId}' is locked and must be unlocked by a monitor.`,
      { testRunId: testRun.testRunId }
    );
  }
};

export const requireParticipantTestRunNotMonitorPaused = (testRun: TestRun): void => {
  if (testRun.status === "paused" && testRun.pauseSource === "monitor") {
    throw new FirstSliceError(
      409,
      "test_run_monitor_paused",
      `Test run '${testRun.testRunId}' is paused by a monitor and can only be continued by a monitor.`,
      { testRunId: testRun.testRunId }
    );
  }
};
