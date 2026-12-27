import type { IncomingMessage } from "node:http";
import type { OperatorAccessScope } from "./workspace-access.js";

export type MonitorOperatorAccess =
  | { kind: "full" }
  | { kind: "groups"; groupKeys: string[] };

export const monitorOperatorAccessByRequest = new WeakMap<
  IncomingMessage,
  MonitorOperatorAccess
>();

export const operatorAdminUserIdByRequest = new WeakMap<IncomingMessage, string>();

export const getMonitorGroupKeys = (request: IncomingMessage): string[] | undefined => {
  const access = monitorOperatorAccessByRequest.get(request);
  return access?.kind === "groups" ? access.groupKeys : undefined;
};

export const describeOperatorAccessScope = (scope: OperatorAccessScope): string => {
  if (scope.kind === "platform") {
    return "platform";
  }

  if (scope.kind === "tenant") {
    return `tenant:${scope.tenantKey}`;
  }

  return `workspace:${scope.tenantKey}/${scope.workspaceKey}`;
};
