export type OpenMonitorRunSuperState =
  | "pending"
  | "locked"
  | "error"
  | "controller_terminated"
  | "connection_lost"
  | "paused"
  | "focus_lost"
  | "idle"
  | "connection_websocket"
  | "connection_polling"
  | "ok";

type MonitorRunFlags = {
  readonly created: boolean;
  readonly locked: boolean;
  readonly paused: boolean;
};

/** Display and profile filters must agree. Earlier conditions take precedence. */
export const resolveMonitorSuperState = (
  testState: Readonly<Record<string, string>>,
  inactiveMs: number,
  run?: MonitorRunFlags
): OpenMonitorRunSuperState => {
  if (testState.status === "pending" || run?.created) {
    return "pending";
  }
  if (testState.status === "locked" || run?.locked) {
    return "locked";
  }
  if (testState.CONTROLLER === "ERROR") {
    return "error";
  }
  if (
    testState.CONTROLLER === "TERMINATED" ||
    testState.CONTROLLER === "TERMINATED_PAUSED"
  ) {
    return "controller_terminated";
  }
  if (testState.CONNECTION === "LOST") {
    return "connection_lost";
  }
  if (testState.CONTROLLER === "PAUSED" || run?.paused) {
    return "paused";
  }
  if (testState.FOCUS === "HAS_NOT") {
    return "focus_lost";
  }
  if (inactiveMs > 5 * 60 * 1_000) {
    return "idle";
  }
  if (testState.CONNECTION === "WEBSOCKET") {
    return "connection_websocket";
  }
  if (testState.CONNECTION === "POLLING") {
    return "connection_polling";
  }
  return "ok";
};
