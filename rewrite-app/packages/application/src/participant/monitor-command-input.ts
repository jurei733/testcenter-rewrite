import { monitorRunCommandTypes } from "@testcenter-rewrite-app/domain";
import type { MonitorRunCommandType } from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "../first-slice-error.js";

export const normalizeMonitorRunCommandType = (value: unknown): MonitorRunCommandType => {
  if (
    typeof value !== "string" ||
    !monitorRunCommandTypes.includes(value as MonitorRunCommandType)
  ) {
    throw new FirstSliceError(
      400,
      "monitor_run_command_type_invalid",
      "Monitor run command type must be 'pause', 'resume', 'complete', 'complete_and_lock', 'goto', 'lock_test', 'unlock_test', 'unlock_navigation', 'lock_navigation', 'set_testlet_time', or 'debug'."
    );
  }

  return value as MonitorRunCommandType;
};

export const formatOriginalMonitorCommandLogContent = (input: {
  commandType: MonitorRunCommandType;
  debugArguments?: string[];
  targetUnitKey: string | null;
  reopenedClosedTestlet: boolean;
  remainingSeconds: number | null;
}): string | null => {
  switch (input.commandType) {
    case "debug":
      return ["debug", ...input.debugArguments ?? []].join(" ");
    case "pause":
    case "resume":
      return input.commandType;
    case "complete":
      return "terminate";
    case "complete_and_lock":
      return "terminate lock";
    case "goto":
      return input.targetUnitKey
        ? [
            "goto",
            "id",
            input.targetUnitKey,
            input.reopenedClosedTestlet && input.remainingSeconds != null
              ? `| closed timeblock reopened - new remaining time ${input.remainingSeconds}`
              : ""
          ].filter(Boolean).join(" ")
        : null;
    default:
      return null;
  }
};

export const normalizeMonitorGotoTargetUnitKey = (value: unknown): string => {
  if (typeof value !== "string" || !value.trim()) {
    throw new FirstSliceError(
      400,
      "monitor_goto_target_unit_required",
      "targetUnitKey is required for a monitor goto command."
    );
  }
  return value.trim();
};

export const normalizeMonitorTimeTargetUnitKey = (value: unknown): string => {
  if (typeof value !== "string" || !value.trim()) {
    throw new FirstSliceError(
      400,
      "monitor_time_target_unit_required",
      "targetUnitKey is required for a monitor set-testlet-time command."
    );
  }
  return value.trim();
};

export const normalizeMonitorTimeRemainingSeconds = (value: unknown): number => {
  const remainingSeconds = Number(value);
  if (
    !Number.isInteger(remainingSeconds) ||
    remainingSeconds < 1 ||
    remainingSeconds > 86_400
  ) {
    throw new FirstSliceError(
      400,
      "monitor_time_remaining_seconds_invalid",
      "remainingSeconds must be an integer from 1 through 86400."
    );
  }
  return remainingSeconds;
};
