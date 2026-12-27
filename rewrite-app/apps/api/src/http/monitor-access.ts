import type { FirstSliceRepository } from "@testcenter-rewrite-app/application";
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

export const canAccessMonitorRuns = async (input: {
  repository: FirstSliceRepository;
  tenantKey: string;
  workspaceKey: string;
  testRunIds: string[];
  groupKeys?: string[];
}): Promise<boolean> => {
  if (!input.groupKeys) {
    return true;
  }
  const workspace = await input.repository.getWorkspaceByScope(
    input.tenantKey,
    input.workspaceKey
  );
  if (!workspace) {
    return false;
  }

  for (const testRunId of input.testRunIds) {
    const testRun = await input.repository.getTestRunById(testRunId);
    if (
      !testRun ||
      testRun.tenantId !== workspace.tenantId ||
      testRun.workspaceId !== workspace.workspaceId
    ) {
      return false;
    }
    const participantSession = await input.repository.getParticipantSessionById(
      testRun.participantSessionId
    );
    if (!participantSession || !input.groupKeys.includes(participantSession.groupKey)) {
      return false;
    }
  }

  return true;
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
